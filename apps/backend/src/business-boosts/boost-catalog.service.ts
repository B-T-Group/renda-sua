import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuration } from '../config/configuration';
import { drinkCandidateWhere } from '../food/drink-classification.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { type BoostInventoryRow, type BoostPreviewProduct, isAlcoholInventory, pickPreviewProducts } from './boost-catalog.util';

/** Item-name candidates (Postgres ARE, \y = word boundary). Broad on purpose; isAlcoholInventory decides. */
const BLOCKED_NAME_IREGEX =
  '\\y(alcool|alcohol|bi[eè]res?|beers?|vins?|wines?|whisk(e)?y|vodka|rhum|rum|gin|champagne|cognac|liqueurs?|spiritueux|cigarettes?|tabac|tobacco|vape|chicha|shisha)';
const ALCOHOL_SCAN_LIMIT = 5000;
const PREVIEW_SCAN = 40;

// business_locations(business_id) via idx_business_locations_business, then
// business_inventory(business_location_id) via idx_business_inventory_location.
const ALCOHOL_CANDIDATES_GQL = `
  query BoostAlcoholCandidates($where: business_inventory_bool_exp!, $limit: Int!) {
    business_inventory(where: $where, limit: $limit) {
      id
      item { name stripe_tax_code_id item_sub_category { name item_category { name } } }
    }
  }
`;

const PREVIEW_GQL = `
  query BoostCatalogPreview($businessId: uuid!, $limit: Int!) {
    business_inventory(
      where: {
        business_location: { business_id: { _eq: $businessId }, is_active: { _eq: true } }
        is_active: { _eq: true }
        item: { item_images: {} }
      }
      order_by: [{ updated_at: desc }]
      limit: $limit
    ) {
      id computed_available_quantity
      item {
        name is_cooked_food stripe_tax_code_id
        item_sub_category { name item_category { name } }
        item_images(order_by: { display_order: asc }, limit: 1) { image_url display_url }
      }
    }
  }
`;

/** The business side of boost catalog ads: what the product set excludes and what the carousel shows. */
@Injectable()
export class BoostCatalogService {
  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly config: ConfigService<Configuration>
  ) {}

  /** Inventory ids (= catalog retailer ids) of the business's alcohol items, active or not. */
  async alcoholRetailerIds(businessId: string): Promise<string[]> {
    const where = {
      business_location: { business_id: { _eq: businessId } },
      _or: [...(drinkCandidateWhere()._or as unknown[]), { item: { name: { _iregex: BLOCKED_NAME_IREGEX } } }],
    };
    const res = await this.hasura.executeQuery<{ business_inventory: BoostInventoryRow[] }>(ALCOHOL_CANDIDATES_GQL, {
      where,
      limit: ALCOHOL_SCAN_LIMIT,
    });
    return (res?.business_inventory ?? []).filter(isAlcoholInventory).map((row) => row.id);
  }

  /** Up to 10 products the boost carousel can show (never alcohol). */
  async previewForBusiness(businessId: string): Promise<{ products: BoostPreviewProduct[] }> {
    const res = await this.hasura.executeQuery<{ business_inventory: BoostInventoryRow[] }>(PREVIEW_GQL, {
      businessId,
      limit: PREVIEW_SCAN,
    });
    const origin = this.config.get('publicAppUrl', { infer: true }) || 'https://app.rendasua.com';
    return { products: pickPreviewProducts(res?.business_inventory ?? [], { origin, max: 10 }) };
  }
}
