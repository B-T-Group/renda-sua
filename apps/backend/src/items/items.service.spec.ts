import { ItemsService } from './items.service';

describe('ItemsService privileged field filtering', () => {
  const ownedItem = {
    id: 'item-1',
    business_id: 'business-1',
    name: 'Old name',
    description: 'Old description',
    moderation_status: 'draft',
    shipping_enabled: false,
    shipping_price: null,
  };

  function createService(item = ownedItem) {
    const hasuraUser = {
      executeQuery: jest.fn().mockResolvedValue({ items_by_pk: item }),
    };
    const hasuraSystem = {
      executeMutation: jest.fn(),
      executeQuery: jest.fn().mockResolvedValue({
        supported_country_states: [{ country_code: 'CM', service_status: 'active' }],
        item_export_markets_aggregate: { aggregate: { count: 1 } },
      }),
    };
    const embeddings = {
      syncItemEmbeddings: jest.fn().mockResolvedValue(undefined),
    };
    const activation = {
      assertItemCanActivate: jest.fn().mockResolvedValue(undefined),
    };
    const service = new ItemsService(
      hasuraUser as any,
      hasuraSystem as any,
      embeddings as any,
      activation as any
    );
    return { service, hasuraSystem };
  }

  it('forces cooked-food min_order_quantity to 1 on create', async () => {
    const { service, hasuraSystem } = createService();
    hasuraSystem.executeQuery.mockResolvedValue({
      item_sub_categories_by_pk: {
        item_category: { name: 'Restaurant & Cooked Food' },
      },
      supported_country_states: [{ country_code: 'CM', service_status: 'active' }],
      item_export_markets_aggregate: { aggregate: { count: 1 } },
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      insert_items_one: {
        id: 'item-1',
        name: 'Griot',
        description: '',
        sku: null,
      },
    });

    await service.createItem('business-1', {
      name: 'Griot',
      item_sub_category_id: 42,
      min_order_quantity: 80,
    });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual(
      expect.objectContaining({
        name: 'Griot',
        item_sub_category_id: 42,
        min_order_quantity: 1,
        business_id: 'business-1',
        is_active: false,
        moderation_status: 'draft',
      })
    );
  });

  it('forces cooked-food min_order_quantity to 1 on update even when omitted', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      item_sub_category_id: 42,
      item_sub_category: {
        item_category: { name: 'Restaurant & Cooked Food' },
      },
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', name: 'Griot' },
    });

    await service.updateItem('business-1', 'item-1', { name: 'Griot' });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      name: 'Griot',
      is_cooked_food: true,
      min_order_quantity: 1,
      initial_deposit_enabled: false,
      initial_deposit_percent: null,
      stripe_tax_code_id: 'txcd_40060003',
    });
  });

  it('forces ownership and moderation defaults when creating an item', async () => {
    const { service, hasuraSystem } = createService();
    hasuraSystem.executeMutation.mockResolvedValue({
      insert_items_one: {
        id: 'item-1',
        name: 'Safe item',
        description: '',
        sku: null,
      },
    });

    await service.createItem('business-1', {
      name: 'Safe item',
      business_id: 'victim-business',
      moderation_status: 'approved',
      is_active: true,
    });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      name: 'Safe item',
      business_id: 'business-1',
      is_active: false,
      moderation_status: 'draft',
      min_order_quantity: 1,
      is_cooked_food: false,
      initial_deposit_enabled: false,
      initial_deposit_percent: null,
    });
  });

  it('drops privileged fields when updating an item', async () => {
    const { service, hasuraSystem } = createService();
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', name: 'New name' },
    });

    await service.updateItem('business-1', 'item-1', {
      name: 'New name',
      business_id: 'victim-business',
      moderation_status: 'approved',
      created_at: '2026-01-01T00:00:00Z',
    });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      name: 'New name',
    });
  });

  it('writes is_cooked_food when moving into Restaurant & Cooked Food', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      is_cooked_food: false,
      item_sub_category_id: 10,
      item_sub_category: {
        item_category: { name: 'Electronics' },
      },
    });
    hasuraSystem.executeQuery.mockResolvedValue({
      item_sub_categories_by_pk: {
        item_category: { name: 'Restaurant & Cooked Food' },
      },
      supported_country_states: [{ country_code: 'CM', service_status: 'active' }],
      item_export_markets_aggregate: { aggregate: { count: 1 } },
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', is_cooked_food: true },
    });

    await service.updateItem('business-1', 'item-1', {
      item_sub_category_id: 42,
    });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      item_sub_category_id: 42,
      is_cooked_food: true,
      min_order_quantity: 1,
      stripe_tax_code_id: 'txcd_40060003',
      initial_deposit_enabled: false,
      initial_deposit_percent: null,
    });
  });

  it('keeps is_cooked_food when the flag is true outside the food category', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      is_cooked_food: true,
      item_sub_category_id: 42,
      item_sub_category: {
        item_category: { name: 'Restaurant & Cooked Food' },
      },
    });
    hasuraSystem.executeQuery.mockResolvedValue({
      item_sub_categories_by_pk: {
        item_category: { name: 'Electronics' },
      },
      supported_country_states: [{ country_code: 'CM', service_status: 'active' }],
      item_export_markets_aggregate: { aggregate: { count: 1 } },
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', name: 'Griot' },
    });

    await service.updateItem('business-1', 'item-1', {
      item_sub_category_id: 99,
    });

    const itemData = hasuraSystem.executeMutation.mock.calls[0][1].itemData;
    expect(itemData).toEqual({
      item_sub_category_id: 99,
      is_cooked_food: true,
      min_order_quantity: 1,
      stripe_tax_code_id: 'txcd_40060003',
      initial_deposit_enabled: false,
      initial_deposit_percent: null,
    });
  });

  it('persists an explicit is_cooked_food update', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      is_cooked_food: false,
      item_sub_category_id: 10,
      item_sub_category: {
        item_category: { name: 'Electronics' },
      },
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', is_cooked_food: true },
    });

    await service.updateItem('business-1', 'item-1', {
      is_cooked_food: true,
    });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      is_cooked_food: true,
      min_order_quantity: 1,
      initial_deposit_enabled: false,
      stripe_tax_code_id: 'txcd_40060003',
      initial_deposit_percent: null,
    });
  });

  it('persists shipping fields when updating an item', async () => {
    const { service, hasuraSystem } = createService();
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', shipping_enabled: true },
    });

    await service.updateItem('business-1', 'item-1', {
      shipping_enabled: true,
      shipping_price: 2500,
      shipping_currency: 'XAF',
    });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      shipping_enabled: true,
      shipping_price: 2500,
      shipping_currency: 'XAF',
    });
  });

  it('enables shipping using the existing shipping_price when price is omitted', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      shipping_enabled: false,
      shipping_price: 2500,
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', shipping_enabled: true },
    });

    await service.updateItem('business-1', 'item-1', {
      shipping_enabled: true,
    });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      shipping_enabled: true,
    });
  });

  it('rejects shipping_enabled without a valid shipping_price', async () => {
    const { service, hasuraSystem } = createService();

    await expect(
      service.updateItem('business-1', 'item-1', {
        shipping_enabled: true,
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  it('rejects clearing shipping_price while shipping remains enabled', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      shipping_enabled: true,
      shipping_price: 2500,
    });

    await expect(
      service.updateItem('business-1', 'item-1', {
        shipping_price: null,
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  it('rejects DECIMAL(10,2) overflow before calling Hasura', async () => {
    const { service, hasuraSystem } = createService();

    await expect(
      service.updateItem('business-1', 'item-1', { price: 100_000_000 })
    ).rejects.toMatchObject({
      status: 400,
      response: { code: 'NUMERIC_FIELD_OVERFLOW' },
    });

    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  it('maps leftover Hasura numeric overflow to HTTP 400', async () => {
    const { service, hasuraSystem } = createService();
    hasuraSystem.executeMutation.mockRejectedValue(
      new Error('numeric field overflow: {"response":{"errors":[]}}')
    );

    await expect(
      service.updateItem('business-1', 'item-1', { price: 12.5 })
    ).rejects.toMatchObject({
      status: 400,
      response: { code: 'NUMERIC_FIELD_OVERFLOW' },
    });
  });

  it('rejects overflow on create as well', async () => {
    const { service, hasuraSystem } = createService();

    await expect(
      service.createItem('business-1', {
        name: 'Huge price',
        price: 1e20,
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  it('persists export_available on create', async () => {
    const { service, hasuraSystem } = createService();
    hasuraSystem.executeMutation.mockResolvedValue({
      insert_items_one: {
        id: 'item-1',
        name: 'Quote part',
        description: '',
        sku: null,
      },
    });

    await service.createItem('business-1', {
      name: 'Quote part',
      export_available: true,
      export_market_country_codes: ['CM'],
      price: 0,
    });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      name: 'Quote part',
      export_available: true,
      price: 0,
      business_id: 'business-1',
      is_active: false,
      moderation_status: 'draft',
      min_order_quantity: 1,
      is_cooked_food: false,
      initial_deposit_enabled: false,
      initial_deposit_percent: null,
    });
  });

  it('rejects export_available create without destination markets', async () => {
    const { service, hasuraSystem } = createService();

    await expect(
      service.createItem('business-1', {
        name: 'Quote part',
        export_available: true,
        price: 0,
      })
    ).rejects.toMatchObject({
      status: 400,
      response: { error: 'EXPORT_MARKETS_REQUIRED' },
    });
    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  it('rejects turning off interest-only without a shopper price', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      export_available: true,
      price: 0,
    });

    await expect(
      service.updateItem('business-1', 'item-1', { export_available: false })
    ).rejects.toMatchObject({
      status: 400,
      response: { error: 'PRICE_REQUIRED' },
    });
    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  it('rejects turning off interest-only when the new price is not positive', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      export_available: true,
      price: 1500,
    });

    await expect(
      service.updateItem('business-1', 'item-1', {
        export_available: false,
        price: 0,
      })
    ).rejects.toMatchObject({
      status: 400,
      response: { error: 'PRICE_REQUIRED' },
    });
    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  it('allows turning off interest-only when a positive price is already stored', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      export_available: true,
      price: 1500,
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', export_available: false },
    });

    await service.updateItem('business-1', 'item-1', { export_available: false });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      export_available: false,
    });
  });

  it('allows turning off interest-only when the update supplies a price', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      export_available: true,
      price: null,
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', export_available: false },
    });

    await service.updateItem('business-1', 'item-1', {
      export_available: false,
      price: 2500,
    });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      export_available: false,
      price: 2500,
    });
  });

  it('replaces destination markets when creating an export item', async () => {
    const { service, hasuraSystem } = createService();
    hasuraSystem.executeMutation.mockResolvedValue({
      insert_items_one: {
        id: 'item-1',
        name: 'Quote part',
        description: '',
        sku: null,
      },
    });

    await service.createItem('business-1', {
      name: 'Quote part',
      export_available: true,
      export_market_country_codes: [' cm ', 'CM', 'CAMEROON'],
      price: 0,
    });

    const marketsCall = hasuraSystem.executeQuery.mock.calls.find((call) =>
      String(call[0]).includes('ActiveExportMarkets')
    );
    expect(String(marketsCall?.[0])).toContain('$codes: [bpchar!]!');
    expect(String(marketsCall?.[0])).not.toContain('$codes: [String!]!');

    const replaceCall = hasuraSystem.executeMutation.mock.calls.find((call) =>
      String(call[0]).includes('insert_item_export_markets')
    );
    expect(replaceCall?.[1]).toEqual({
      itemId: 'item-1',
      objects: [{ item_id: 'item-1', country_code: 'CM' }],
    });
  });

  it('rejects invalid or inactive export destination markets', async () => {
    const { service, hasuraSystem } = createService();

    await expect(
      service.createItem('business-1', {
        name: 'Quote part',
        export_available: true,
        export_market_country_codes: ['CAMEROON'],
        price: 0,
      })
    ).rejects.toMatchObject({
      status: 400,
      response: { error: 'INVALID_EXPORT_MARKETS' },
    });

    await expect(
      service.createItem('business-1', {
        name: 'Quote part',
        export_available: true,
        export_market_country_codes: 'CM' as unknown as string[],
        price: 0,
      })
    ).rejects.toMatchObject({
      status: 400,
      response: { error: 'INVALID_EXPORT_MARKETS' },
    });

    await expect(
      service.createItem('business-1', {
        name: 'Quote part',
        export_available: true,
        export_market_country_codes: ['US'],
        price: 0,
      })
    ).rejects.toMatchObject({
      status: 400,
      response: { error: 'INVALID_EXPORT_MARKETS' },
    });
    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  it('clears destination markets when export is turned off', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      export_available: true,
      price: 1500,
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', export_available: false },
    });

    await service.updateItem('business-1', 'item-1', {
      export_available: false,
    });

    const clearCall = hasuraSystem.executeMutation.mock.calls.find((call) =>
      String(call[0]).includes('ClearExportMarkets')
    );
    expect(clearCall?.[1]).toEqual({ itemId: 'item-1' });
  });

  it('rejects turning on export when the item has no destination markets', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      export_available: false,
    });
    hasuraSystem.executeQuery.mockResolvedValue({
      supported_country_states: [
        { country_code: 'CM', service_status: 'active' },
      ],
      item_export_markets_aggregate: { aggregate: { count: 0 } },
    });

    await expect(
      service.updateItem('business-1', 'item-1', { export_available: true })
    ).rejects.toMatchObject({
      status: 400,
      response: { error: 'EXPORT_MARKETS_REQUIRED' },
    });
    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  it('allows turning on export when destination markets already exist', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      export_available: false,
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', export_available: true },
    });

    await service.updateItem('business-1', 'item-1', { export_available: true });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      export_available: true,
    });
    expect(
      hasuraSystem.executeMutation.mock.calls.some((call) =>
        String(call[0]).includes('item_export_markets')
      )
    ).toBe(false);
  });

  it('replaces destination markets when updating an export item', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      export_available: true,
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', export_available: true },
    });

    await service.updateItem('business-1', 'item-1', {
      export_market_country_codes: [' cm ', 'CM'],
    });

    const replaceCall = hasuraSystem.executeMutation.mock.calls.find((call) =>
      String(call[0]).includes('insert_item_export_markets')
    );
    expect(replaceCall?.[1]).toEqual({
      itemId: 'item-1',
      objects: [{ item_id: 'item-1', country_code: 'CM' }],
    });
  });

  it('leaves destination markets unchanged when export stays on without new codes', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      export_available: true,
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1', export_available: true },
    });

    await service.updateItem('business-1', 'item-1', { export_available: true });

    expect(
      hasuraSystem.executeMutation.mock.calls.some((call) =>
        String(call[0]).includes('item_export_markets')
      )
    ).toBe(false);
  });

  it('persists an initial deposit percent for a non-food item', async () => {
    const { service, hasuraSystem } = createService();
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1' },
    });

    await service.updateItem('business-1', 'item-1', {
      initial_deposit_enabled: true,
      initial_deposit_percent: 15,
    });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      initial_deposit_enabled: true,
      initial_deposit_percent: 15,
    });
  });

  it('keeps the deposit on when only the percent is updated', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      initial_deposit_enabled: true,
      initial_deposit_percent: 10,
    });
    hasuraSystem.executeMutation.mockResolvedValue({
      update_items_by_pk: { id: 'item-1' },
    });

    await service.updateItem('business-1', 'item-1', {
      initial_deposit_percent: 20,
    });

    expect(hasuraSystem.executeMutation.mock.calls[0][1].itemData).toEqual({
      initial_deposit_enabled: true,
      initial_deposit_percent: 20,
    });
  });

  it('rejects a deposit on a cooked-food item', async () => {
    const { service, hasuraSystem } = createService({
      ...ownedItem,
      is_cooked_food: true,
      item_sub_category: {
        item_category: { name: 'Restaurant & Cooked Food' },
      },
    });

    await expect(
      service.updateItem('business-1', 'item-1', {
        initial_deposit_enabled: true,
        initial_deposit_percent: 10,
      })
    ).rejects.toMatchObject({ status: 400 });
    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  it('rejects a deposit percent outside 1 to 25', async () => {
    const { service, hasuraSystem } = createService();

    await expect(
      service.updateItem('business-1', 'item-1', {
        initial_deposit_enabled: true,
        initial_deposit_percent: 30,
      })
    ).rejects.toMatchObject({ status: 400 });
    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  describe('product title limit', () => {
    const longTitle = 'x'.repeat(81);

    it('rejects a new title over 80 characters and writes nothing', async () => {
      const { service, hasuraSystem } = createService();
      await expect(
        service.createItem('business-1', {
          name: longTitle,
          item_sub_category_id: 42,
        })
      ).rejects.toMatchObject({
        status: 400,
        response: { error: 'ITEM_TITLE_TOO_LONG', max_length: 80 },
      });
      expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
    });

    it('accepts a new title of exactly 80 characters', async () => {
      const { service, hasuraSystem } = createService();
      hasuraSystem.executeMutation.mockResolvedValue({
        insert_items_one: { id: 'item-1', name: 'x', description: '', sku: null },
      });
      await service.createItem('business-1', {
        name: 'x'.repeat(80),
        item_sub_category_id: 42,
      });
      expect(hasuraSystem.executeMutation).toHaveBeenCalled();
    });

    it('rejects changing a title to over 80 characters', async () => {
      const { service, hasuraSystem } = createService();
      await expect(
        service.updateItem('business-1', 'item-1', { name: longTitle })
      ).rejects.toMatchObject({
        status: 400,
        response: { error: 'ITEM_TITLE_TOO_LONG' },
      });
      expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
    });

    it('rejects an admin edit to an over-long title too', async () => {
      const { service, hasuraSystem } = createService();
      hasuraSystem.executeQuery.mockResolvedValue({ items_by_pk: ownedItem });
      await expect(
        service.adminUpdateItem('item-1', { name: longTitle })
      ).rejects.toMatchObject({ status: 400 });
    });

    it('lets an existing over-long title keep saving other edits', async () => {
      const legacy = { ...ownedItem, name: 'L'.repeat(91) };
      const { service, hasuraSystem } = createService(legacy);
      hasuraSystem.executeMutation.mockResolvedValue({
        update_items_by_pk: { id: 'item-1', name: legacy.name },
      });
      await service.updateItem('business-1', 'item-1', {
        name: legacy.name,
        description: 'New description',
      });
      expect(hasuraSystem.executeMutation).toHaveBeenCalled();
      await service.updateItem('business-1', 'item-1', {
        description: 'Another description',
      });
      expect(hasuraSystem.executeMutation).toHaveBeenCalledTimes(2);
    });

    it('lets an over-long title be shortened by an edit', async () => {
      const legacy = { ...ownedItem, name: 'L'.repeat(91) };
      const { service, hasuraSystem } = createService(legacy);
      hasuraSystem.executeMutation.mockResolvedValue({
        update_items_by_pk: { id: 'item-1', name: 'Short' },
      });
      await service.updateItem('business-1', 'item-1', { name: 'Short' });
      expect(hasuraSystem.executeMutation).toHaveBeenCalled();
    });
  });
});
