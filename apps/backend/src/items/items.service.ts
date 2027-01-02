import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { MerchantAnalyticsService } from '../posthog/merchant-analytics.service';
import { normalizeWeightUnit } from '../common/weight-units';
import { ItemEmbeddingService } from '../embeddings/item-embedding.service';
import { resolveCookedFoodMinOrderQuantity, cookedFoodIgnoresStock } from '../food/food-inventory-quantity.util';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { ItemActivationValidationService } from '../image-validation/item-activation-validation.service';
import { UpdateItemDto } from '../business-items/dto/update-item.dto';
import {
  assertItemDecimalField,
  rethrowNumericOverflow,
} from './item-numeric-fields';
import { resolveInitialDepositSave } from './initial-deposit.util';
import { assertProductTitleLength } from '../common/product-title';
import { resolveItemStripeTaxCode } from '../stripe-tax/cooked-food-tax-code.util';

/** Payload for `items` insert; `business_id` is set by the service. */
export type ItemsInsertInput = Record<string, unknown>;

const MUTABLE_ITEM_FIELDS = [
  'name',
  'description',
  'item_sub_category_id',
  'weight',
  'weight_unit',
  'dimensions',
  'price',
  'currency',
  'sku',
  'brand_id',
  'model',
  'color',
  'is_fragile',
  'is_perishable',
  'is_used',
  'requires_special_handling',
  'max_delivery_distance',
  'estimated_delivery_time',
  'preparation_minutes',
  'is_cooked_food',
  'initial_deposit_enabled',
  'initial_deposit_percent',
  'min_order_quantity',
  'max_order_quantity',
  'is_active',
  'pay_on_delivery_enabled',
  'export_available',
  'pay_at_pickup_enabled',
  'shipping_enabled',
  'shipping_price',
  'shipping_currency',
  'status',
  'stripe_tax_code_id',
  'negotiation_enabled',
  'min_negotiable_price',
] as const;

const GET_ITEM_BY_ID = `
  query GetItemById($itemId: uuid!) {
    items_by_pk(id: $itemId) {
      id
      business_id
      name
      description
      moderation_status
      shipping_enabled
      shipping_price
      price
      export_available
      is_cooked_food
      stripe_tax_code_id
      item_sub_category_id
      item_sub_category {
        item_category {
          name
        }
      }
    }
  }
`;

const INSERT_ITEM = `
  mutation CreateItem($itemData: items_insert_input!) {
    insert_items_one(object: $itemData) {
      id
      name
      description
      sku
    }
  }
`;

const UPDATE_ITEM = `
  mutation UpdateItem($id: uuid!, $itemData: items_set_input!) {
    update_items_by_pk(
      pk_columns: { id: $id }
      _set: $itemData
    ) {
      id
      name
      description
      item_sub_category_id
      pay_on_delivery_enabled
      pay_at_pickup_enabled
      shipping_enabled
      shipping_price
      shipping_currency
      weight
      weight_unit
      dimensions
      price
      currency
      sku
      brand_id
      model
      color
      is_fragile
      is_perishable
      is_used
      requires_special_handling
      max_delivery_distance
      estimated_delivery_time
      preparation_minutes
      min_order_quantity
      max_order_quantity
      is_active
      moderation_status
      business_id
      created_at
      updated_at
      brand {
        id
        name
        description
      }
      item_sub_category {
        id
        name
        google_product_category
        fb_product_category
        google_product_category_row {
          id
          name_en
          name_fr
        }
        fb_product_category_row {
          id
          name_en
          name_fr
        }
        item_category {
          id
          name
        }
      }
    }
  }
`;

@Injectable()
export class ItemsService {
  private readonly logger = new Logger(ItemsService.name);

  constructor(
    private readonly hasuraUserService: HasuraUserService,
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly itemEmbeddingService: ItemEmbeddingService,
    private readonly activationValidation: ItemActivationValidationService,
    @Optional() private readonly merchantAnalytics?: MerchantAnalyticsService
  ) {}

  async createItem(
    businessId: string,
    input: ItemsInsertInput
  ): Promise<Record<string, unknown>> {
    const marketCodes = this.extractExportMarketCodes(input);
    const mutable = this.pickMutableFields(input);
    assertProductTitleLength(mutable.name);
    const categoryName = await this.resolveCategoryNameForSubCategory(
      mutable.item_sub_category_id
    );
    const isCookedFood =
      typeof mutable.is_cooked_food === 'boolean'
        ? mutable.is_cooked_food || cookedFoodIgnoresStock(categoryName)
        : cookedFoodIgnoresStock(categoryName);
    const itemData = {
      ...mutable,
      ...this.requireInitialDepositFields(mutable, isCookedFood, true),
      is_cooked_food: isCookedFood,
      min_order_quantity: resolveCookedFoodMinOrderQuantity({
        requestedMin:
          typeof mutable.min_order_quantity === 'number'
            ? mutable.min_order_quantity
            : null,
        categoryName,
        isCookedFood,
      }),
      business_id: businessId,
      ...this.cookedFoodTaxCodeOnCreate(mutable, isCookedFood),
      // Never allow clients to activate on create; moderation must approve first
      is_active: false,
      // Explicit draft so create-from-image / catalog creates never inherit a
      // surprising status if defaults or presets change.
      moderation_status: 'draft',
    };
    this.assertShippingFields(itemData);
    const isExport =
      (itemData as Record<string, unknown>).export_available === true;
    if (marketCodes !== undefined || isExport) {
      await this.assertExportDestinations(isExport, marketCodes ?? [], true);
    }
    const result = await this.mutateItem<{
      insert_items_one: {
        id: string;
        name: string;
        description: string;
        sku: string | null;
      } | null;
    }>(INSERT_ITEM, { itemData });
    const row = result?.insert_items_one;
    if (!row?.id) {
      throw new HttpException(
        { success: false, error: 'Failed to create item' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    const createdFields = itemData as Record<string, unknown>;
    this.merchantAnalytics?.listingCreated({
      businessId,
      listingId: row.id,
      listingType: 'product',
      currency:
        typeof createdFields.currency === 'string'
          ? createdFields.currency
          : null,
      categoryId:
        typeof createdFields.item_sub_category_id === 'number' ||
        typeof createdFields.item_sub_category_id === 'string'
          ? createdFields.item_sub_category_id
          : null,
      isCookedFood,
      source: 'catalog',
    });
    await this.syncEmbeddings(row.id, row.name, row.description ?? '');
    if (marketCodes !== undefined || isExport) {
      await this.syncExportMarkets(row.id, marketCodes ?? [], isExport);
    }
    return row as Record<string, unknown>;
  }

  async updateItem(
    businessId: string,
    itemId: string,
    updates: UpdateItemDto | Record<string, unknown>
  ): Promise<Record<string, unknown> | null> {
    const item = await this.requireOwnedItem(businessId, itemId);
    return this.applyItemUpdate(itemId, item, updates);
  }

  /** Platform admin update — system client, no business ownership check. */
  async adminUpdateItem(
    itemId: string,
    updates: UpdateItemDto | Record<string, unknown>
  ): Promise<Record<string, unknown> | null> {
    const item = await this.requireItemById(itemId);
    return this.applyItemUpdate(itemId, item, updates);
  }

  private async applyItemUpdate(
    itemId: string,
    item: {
      name: string;
      description: string;
      moderation_status: string;
      shipping_enabled?: boolean | null;
      shipping_price?: number | null;
      price?: number | null;
      export_available?: boolean | null;
      is_cooked_food?: boolean | null;
      item_sub_category_id?: number | null;
      item_sub_category?: {
        item_category?: { name?: string | null } | null;
      } | null;
    },
    updates: UpdateItemDto | Record<string, unknown>
  ): Promise<Record<string, unknown> | null> {
    // Only a CHANGED title is checked, so an existing over-long title keeps
    // saving other edits (price, stock, description) untouched.
    if (
      typeof updates.name === 'string' &&
      updates.name.trim() !== (item.name ?? '').trim()
    ) {
      assertProductTitleLength(updates.name);
    }
    const marketCodes = this.extractExportMarketCodes(updates);
    const itemData = await this.normalizeUpdatePayloadWithFoodMin(item, updates);
    this.applyCookedFoodTaxCode(item, itemData);
    this.assertNegotiationFields(itemData, item);
    this.assertShippingFields(itemData, item);
    this.assertExportAvailableClearRequiresPrice(itemData, item);
    await this.assertActivationAllowed(item, itemData, itemId);
    const nextExportAvailable =
      itemData.export_available !== undefined
        ? itemData.export_available === true
        : item.export_available === true;
    if (marketCodes !== undefined || itemData.export_available !== undefined) {
      await this.assertExportDestinations(
        nextExportAvailable,
        marketCodes,
        false,
        itemId
      );
    }
    const result = await this.mutateItem<{
      update_items_by_pk: Record<string, unknown> | null;
    }>(UPDATE_ITEM, { id: itemId, itemData });
    const updated = result?.update_items_by_pk;
    const nextName =
      typeof updates.name === 'string' ? updates.name : item.name;
    const nextDesc =
      typeof updates.description === 'string'
        ? updates.description
        : item.description ?? '';
    await this.syncEmbeddings(itemId, nextName, nextDesc, {
      previousName: item.name,
      previousDescription: item.description ?? '',
    });
    if (marketCodes !== undefined || itemData.export_available !== undefined) {
      await this.syncExportMarkets(
        itemId,
        marketCodes ?? (nextExportAvailable ? undefined : []),
        nextExportAvailable
      );
    }
    return updated;
  }

  private assertNegotiationFields(
    itemData: Record<string, unknown>,
    existingItem: { is_cooked_food?: boolean | null }
  ): void {
    const nextCooked =
      itemData.is_cooked_food !== undefined
        ? itemData.is_cooked_food === true
        : existingItem.is_cooked_food === true;
    if (itemData.negotiation_enabled === true && nextCooked) {
      throw new HttpException(
        {
          success: false,
          error: 'Price negotiation is not available for restaurant items',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    if (itemData.min_negotiable_price !== undefined) {
      if (
        itemData.min_negotiable_price === null ||
        itemData.min_negotiable_price === ''
      ) {
        itemData.min_negotiable_price = null;
      } else {
        const parsed = Number(itemData.min_negotiable_price);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          throw new HttpException(
            {
              success: false,
              error: 'min_negotiable_price must be a positive number or null',
            },
            HttpStatus.BAD_REQUEST
          );
        }
        itemData.min_negotiable_price = Number(parsed.toFixed(2));
      }
    }
  }

    private async assertExportDestinations(
    exportAvailable: boolean,
    countryCodes: string[] | undefined,
    isCreate: boolean,
    itemId?: string
  ): Promise<void> {
    if (!exportAvailable) return;
    if (countryCodes !== undefined) {
      if (countryCodes.length === 0) throw this.exportMarketsRequiredError();
      await this.normalizeExportMarketCodes(countryCodes);
      return;
    }
    if (isCreate || !itemId) throw this.exportMarketsRequiredError();
    const count = await this.countExportMarkets(itemId);
    if (count === 0) throw this.exportMarketsRequiredError();
  }

  private async countExportMarkets(itemId: string): Promise<number> {
    const existing = await this.hasuraSystemService.executeQuery<{
      item_export_markets_aggregate: { aggregate: { count: number } | null };
    }>(
      `query CountExportMarkets($itemId: uuid!) {
        item_export_markets_aggregate(where: { item_id: { _eq: $itemId } }) {
          aggregate { count }
        }
      }`,
      { itemId }
    );
    return existing.item_export_markets_aggregate?.aggregate?.count ?? 0;
  }

  private exportMarketsRequiredError(): HttpException {
    return new HttpException(
      {
        success: false,
        error: 'EXPORT_MARKETS_REQUIRED',
        message:
          'Select at least one destination export market when export is available',
      },
      HttpStatus.BAD_REQUEST
    );
  }

  /**
   * Replace destination markets for an export item.
   * When export_available is false, clears all markets.
   * When codes is undefined and still export-available, leaves markets unchanged.
   */
  async syncExportMarkets(
    itemId: string,
    countryCodes: string[] | undefined,
    exportAvailable: boolean
  ): Promise<void> {
    if (!exportAvailable) {
      await this.hasuraSystemService.executeMutation(
        `mutation ClearExportMarkets($itemId: uuid!) {
          delete_item_export_markets(where: { item_id: { _eq: $itemId } }) {
            affected_rows
          }
        }`,
        { itemId }
      );
      return;
    }
    if (countryCodes === undefined) return;
    const normalized = await this.normalizeExportMarketCodes(countryCodes);
    if (normalized.length === 0) {
      throw this.exportMarketsRequiredError();
    }
    await this.hasuraSystemService.executeMutation(
      `mutation ReplaceExportMarkets(
        $itemId: uuid!
        $objects: [item_export_markets_insert_input!]!
      ) {
        delete_item_export_markets(where: { item_id: { _eq: $itemId } }) {
          affected_rows
        }
        insert_item_export_markets(objects: $objects) {
          affected_rows
        }
      }`,
      {
        itemId,
        objects: normalized.map((country_code) => ({
          item_id: itemId,
          country_code,
        })),
      }
    );
  }

  private extractExportMarketCodes(
    input: Record<string, unknown> | UpdateItemDto
  ): string[] | undefined {
    const source = input as Record<string, unknown>;
    if (
      !Object.prototype.hasOwnProperty.call(
        source,
        'export_market_country_codes'
      )
    ) {
      return undefined;
    }
    const raw = source.export_market_country_codes;
    if (!Array.isArray(raw)) {
      throw new HttpException(
        {
          success: false,
          error: 'INVALID_EXPORT_MARKETS',
          message: 'export_market_country_codes must be an array of country codes',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    return raw.map((c) => String(c));
  }

  private async normalizeExportMarketCodes(
    countryCodes: string[]
  ): Promise<string[]> {
    const unique = [
      ...new Set(
        countryCodes
          .map((c) => c.trim().toUpperCase())
          .filter((c) => /^[A-Z]{2}$/.test(c))
      ),
    ];
    if (unique.length === 0) {
      throw new HttpException(
        {
          success: false,
          error: 'INVALID_EXPORT_MARKETS',
          message:
            'export_market_country_codes must include valid ISO-2 country codes',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    const result = await this.hasuraSystemService.executeQuery<{
      supported_country_states: Array<{
        country_code: string;
        service_status: string;
      }>;
    }>(
      `query ActiveExportMarkets($codes: [bpchar!]!) {
        supported_country_states(
          where: {
            country_code: { _in: $codes }
            service_status: { _eq: "active" }
          }
        ) {
          country_code
          service_status
        }
      }`,
      { codes: unique }
    );
    const active = new Set(
      (result.supported_country_states ?? []).map((r) =>
        r.country_code.toUpperCase()
      )
    );
    const invalid = unique.filter((c) => !active.has(c));
    if (invalid.length > 0) {
      throw new HttpException(
        {
          success: false,
          error: 'INVALID_EXPORT_MARKETS',
          message: `Export markets must be active supported countries: ${invalid.join(
            ', '
          )}`,
        },
        HttpStatus.BAD_REQUEST
      );
    }
    return unique;
  }

  private assertExportAvailableClearRequiresPrice(
    itemData: Record<string, unknown>,
    existing: { price?: number | null; export_available?: boolean | null }
  ): void {
    if (itemData.export_available !== false) return;
    const nextPrice =
      itemData.price !== undefined ? itemData.price : existing.price;
    if (
      typeof nextPrice === 'number' &&
      !Number.isNaN(nextPrice) &&
      nextPrice > 0
    ) {
      return;
    }
    throw new HttpException(
      {
        success: false,
        error: 'PRICE_REQUIRED',
        message:
          'A valid price is required before turning off export availability',
      },
      HttpStatus.BAD_REQUEST
    );
  }

  private async assertActivationAllowed(
    item: { moderation_status: string },
    itemData: Record<string, unknown>,
    itemId: string
  ): Promise<void> {
    if (itemData.is_active !== true) return;
    if (item.moderation_status !== 'approved') {
      throw new HttpException(
        {
          success: false,
          error: 'ITEM_NOT_APPROVED',
          message:
            'Item must be approved by moderation before it can be activated.',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    await this.activationValidation.assertItemCanActivate(itemId);
  }

  private async requireOwnedItem(
    businessId: string,
    itemId: string
  ): Promise<{
    name: string;
    description: string;
    moderation_status: string;
    shipping_enabled?: boolean | null;
    shipping_price?: number | null;
    price?: number | null;
    export_available?: boolean | null;
    item_sub_category_id?: number | null;
    item_sub_category?: {
      item_category?: { name?: string | null } | null;
    } | null;
  }> {
    const result = await this.hasuraUserService.executeQuery<{
      items_by_pk: {
        id: string;
        business_id: string;
        name: string;
        description: string;
        moderation_status: string;
        shipping_enabled?: boolean | null;
        shipping_price?: number | null;
        price?: number | null;
        export_available?: boolean | null;
        item_sub_category_id?: number | null;
        item_sub_category?: {
          item_category?: { name?: string | null } | null;
        } | null;
      } | null;
    }>(GET_ITEM_BY_ID, { itemId });
    const item = result?.items_by_pk;
    if (!item || item.business_id !== businessId) {
      throw new HttpException(
        { success: false, error: 'Item not found or not owned by business' },
        HttpStatus.FORBIDDEN
      );
    }
    return item;
  }

  private async requireItemById(itemId: string): Promise<{
    name: string;
    description: string;
    moderation_status: string;
    shipping_enabled?: boolean | null;
    shipping_price?: number | null;
    price?: number | null;
    export_available?: boolean | null;
    is_cooked_food?: boolean | null;
    item_sub_category_id?: number | null;
    item_sub_category?: {
      item_category?: { name?: string | null } | null;
    } | null;
  }> {
    const result = await this.hasuraSystemService.executeQuery<{
      items_by_pk: {
        id: string;
        name: string;
        description: string;
        moderation_status: string;
        shipping_enabled?: boolean | null;
        shipping_price?: number | null;
        price?: number | null;
        export_available?: boolean | null;
        is_cooked_food?: boolean | null;
        item_sub_category_id?: number | null;
        item_sub_category?: {
          item_category?: { name?: string | null } | null;
        } | null;
      } | null;
    }>(GET_ITEM_BY_ID, { itemId });
    const item = result?.items_by_pk;
    if (!item) {
      throw new HttpException(
        { success: false, error: 'Item not found' },
        HttpStatus.NOT_FOUND
      );
    }
    return item;
  }

  /**
   * Persist cooked-food when the client sends the flag or the item is under
   * Restaurant & Cooked Food — either wins. Recategorize alone does not clear
   * an existing true flag (flag stays until an explicit false is sent and the
   * category is no longer food).
   */
  private async normalizeUpdatePayloadWithFoodMin(
    existing: {
      item_sub_category_id?: number | null;
      is_cooked_food?: boolean | null;
      item_sub_category?: {
        item_category?: { name?: string | null } | null;
      } | null;
    },
    updates: UpdateItemDto | Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const itemData = this.pickMutableFields(updates);
    const withDescription: Record<string, unknown> = {
      ...itemData,
      ...(Object.prototype.hasOwnProperty.call(itemData, 'description') &&
      (itemData.description === undefined || itemData.description === null)
        ? { description: '' }
        : {}),
    };
    const nextSubCategoryId =
      withDescription.item_sub_category_id !== undefined
        ? withDescription.item_sub_category_id
        : existing.item_sub_category_id;
    const categoryName =
      nextSubCategoryId === existing.item_sub_category_id
        ? existing.item_sub_category?.item_category?.name
        : await this.resolveCategoryNameForSubCategory(nextSubCategoryId);
    const requestedMin =
      typeof withDescription.min_order_quantity === 'number'
        ? withDescription.min_order_quantity
        : null;
    const explicitFlag = withDescription.is_cooked_food;
    const hasExplicitFlag = typeof explicitFlag === 'boolean';
    const isCookedFood = hasExplicitFlag
      ? explicitFlag || cookedFoodIgnoresStock(categoryName)
      : this.resolveExistingCookedFoodFlag(existing, categoryName);

    if (!hasExplicitFlag) {
      delete withDescription.is_cooked_food;
    }

    if (cookedFoodIgnoresStock(categoryName, isCookedFood)) {
      return this.withInitialDeposit(withDescription, isCookedFood, {
        ...withDescription,
        is_cooked_food: true,
        min_order_quantity: 1,
      });
    }

    if (Object.prototype.hasOwnProperty.call(withDescription, 'min_order_quantity')) {
      return this.withInitialDeposit(withDescription, isCookedFood, {
        ...withDescription,
        min_order_quantity: resolveCookedFoodMinOrderQuantity({
          requestedMin,
          categoryName,
          isCookedFood,
        }),
      });
    }
    return this.withInitialDeposit(withDescription, isCookedFood, withDescription);
  }

  /** Cooked food saved with no tax code or the general default gets the prepared-food code. */
  private cookedFoodTaxCodeOnCreate(
    mutable: Record<string, unknown>,
    isCookedFood: boolean
  ): Record<string, unknown> {
    const provided = Object.prototype.hasOwnProperty.call(
      mutable,
      'stripe_tax_code_id'
    );
    const code = resolveItemStripeTaxCode({
      isCookedFood,
      wasCookedFood: false,
      requestedTaxCode: mutable.stripe_tax_code_id,
      taxCodeProvided: provided,
    });
    return code === undefined ? {} : { stripe_tax_code_id: code };
  }

  /**
   * On update: cooked food with no code or the general default gets the
   * prepared-food code (a seller's non-default code is kept); an item that
   * stops being cooked food and still has the prepared-food code goes back
   * to the general default.
   */
  private applyCookedFoodTaxCode(
    existing: {
      is_cooked_food?: boolean | null;
      stripe_tax_code_id?: string | null;
      item_sub_category?: {
        item_category?: { name?: string | null } | null;
      } | null;
    },
    itemData: Record<string, unknown>
  ): void {
    // normalizeUpdatePayloadWithFoodMin writes is_cooked_food: true whenever the
    // resolved item is cooked food.
    const isCookedFood = itemData.is_cooked_food === true;
    const wasCookedFood = cookedFoodIgnoresStock(
      existing.item_sub_category?.item_category?.name,
      existing.is_cooked_food
    );
    const provided = Object.prototype.hasOwnProperty.call(
      itemData,
      'stripe_tax_code_id'
    );
    const code = resolveItemStripeTaxCode({
      isCookedFood,
      wasCookedFood,
      requestedTaxCode: itemData.stripe_tax_code_id,
      taxCodeProvided: provided,
      existingTaxCode: existing.stripe_tax_code_id,
    });
    if (code !== undefined) {
      itemData.stripe_tax_code_id = code;
    }
  }

  private withInitialDeposit(
    source: Record<string, unknown>,
    isCookedFood: boolean,
    payload: Record<string, unknown>
  ): Record<string, unknown> {
    return {
      ...payload,
      ...this.requireInitialDepositFields(source, isCookedFood, false),
    };
  }

  private requireInitialDepositFields(
    source: Record<string, unknown>,
    isCookedFood: boolean,
    force: boolean
  ): Record<string, unknown> {
    const touchDeposit =
      force ||
      Object.prototype.hasOwnProperty.call(source, 'initial_deposit_enabled') ||
      Object.prototype.hasOwnProperty.call(source, 'initial_deposit_percent');
    const resolved = resolveInitialDepositSave({
      isCookedFood,
      enabled: source.initial_deposit_enabled,
      percent: source.initial_deposit_percent,
      touchDeposit,
    });
    if (resolved.error) {
      throw new HttpException(
        { success: false, message: resolved.error },
        HttpStatus.BAD_REQUEST
      );
    }
    return resolved.fields ?? {};
  }

  private resolveExistingCookedFoodFlag(
    existing: {
      is_cooked_food?: boolean | null;
    },
    categoryName?: string | null
  ): boolean {
    return cookedFoodIgnoresStock(categoryName, existing.is_cooked_food);
  }
  private async resolveCategoryNameForSubCategory(
    subCategoryId: unknown
  ): Promise<string | null> {
    const id =
      typeof subCategoryId === 'number'
        ? subCategoryId
        : typeof subCategoryId === 'string' && /^\d+$/.test(subCategoryId)
          ? Number(subCategoryId)
          : null;
    if (id == null) return null;
    const result = await this.hasuraSystemService.executeQuery<{
      item_sub_categories_by_pk: {
        item_category?: { name?: string | null } | null;
      } | null;
    }>(
      `query CategoryNameForSubCategory($id: Int!) {
        item_sub_categories_by_pk(id: $id) {
          item_category { name }
        }
      }`,
      { id }
    );
    return result.item_sub_categories_by_pk?.item_category?.name ?? null;
  }

  private pickMutableFields(
    input: Record<string, unknown> | UpdateItemDto
  ): Record<string, unknown> {
    const source = input as Record<string, unknown>;
    return Object.fromEntries(
      MUTABLE_ITEM_FIELDS.filter((field) =>
        Object.prototype.hasOwnProperty.call(source, field)
      ).map((field) => {
        const value = source[field];
        if (field === 'weight_unit') {
          return [field, this.resolveWeightUnit(value)];
        }
        assertItemDecimalField(field, value);
        return [field, value];
      })
    );
  }

  private assertShippingFields(
    itemData: Record<string, unknown>,
    existing?: {
      shipping_enabled?: boolean | null;
      shipping_price?: number | null;
    }
  ): void {
    const enabled =
      itemData.shipping_enabled !== undefined
        ? itemData.shipping_enabled === true
        : existing?.shipping_enabled === true;
    if (!enabled) return;
    const price =
      itemData.shipping_price !== undefined
        ? itemData.shipping_price
        : existing?.shipping_price;
    if (!this.shippingPriceIsValid(price)) {
      throw new HttpException(
        {
          success: false,
          error:
            'shipping_price is required and must be >= 0 when shipping is enabled',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  private async mutateItem<T>(
    mutation: string,
    variables: Record<string, unknown>
  ): Promise<T> {
    try {
      return await this.hasuraSystemService.executeMutation<T>(
        mutation,
        variables
      );
    } catch (error: any) {
      rethrowNumericOverflow(error);
      throw error;
    }
  }

  private shippingPriceIsValid(price: unknown): price is number {
    return typeof price === 'number' && !Number.isNaN(price) && price >= 0;
  }

  private resolveWeightUnit(value: unknown): string | null {
    if (value == null || (typeof value === 'string' && !value.trim())) {
      return null;
    }
    if (typeof value !== 'string') {
      throw new HttpException(
        {
          success: false,
          error: 'Invalid weight_unit. Allowed: g, kg, lb, oz',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    const normalized = normalizeWeightUnit(value);
    if (!normalized) {
      throw new HttpException(
        {
          success: false,
          error: `Invalid weight_unit "${value}". Allowed: g, kg, lb, oz`,
        },
        HttpStatus.BAD_REQUEST
      );
    }
    return normalized;
  }

  private async syncEmbeddings(
    itemId: string,
    name: string,
    description: string,
    options?: { previousName?: string; previousDescription?: string }
  ): Promise<void> {
    try {
      await this.itemEmbeddingService.syncItemEmbeddings(
        itemId,
        { name, description },
        options
      );
    } catch (error: any) {
      this.logger.warn(
        `Item embeddings sync failed for ${itemId}: ${error?.message ?? error}`
      );
    }
  }
}
