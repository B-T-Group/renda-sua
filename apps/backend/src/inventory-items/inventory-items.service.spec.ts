jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../addresses/addresses.service', () => ({
  AddressesService: class AddressesService {},
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));

import { InventoryItemsService } from './inventory-items.service';
import { FOOD_CATEGORY_NAME } from '../food/food.constants';
import { PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY } from '../food/pay-after-confirm.util';

describe('InventoryItemsService.buildInventoryCatalogWhere', () => {
  function createService(options?: {
    validateLocationSupport?: boolean;
    exportMarket?: boolean;
    exportMarketThrows?: boolean;
    supportedCountries?: string[];
  }) {
    const hasuraSystemService = {
      executeQuery: jest.fn().mockImplementation(async (query: string) => {
        if (query.includes('ValidateExportMarket')) {
          if (options?.exportMarketThrows) {
            throw new Error('export market down');
          }
          const allowed =
            options?.exportMarket ?? options?.validateLocationSupport !== false;
          return {
            supported_country_states: allowed ? [{ id: '1' }] : [],
          };
        }
        if (query.includes('ValidateLocationSupport')) {
          return {
            supported_country_states: options?.validateLocationSupport === false ? [] : [{ id: '1' }],
          };
        }
        if (query.includes('GetSupportedCountryCodes')) {
          return {
            supported_country_states: (options?.supportedCountries ?? ['CA', 'CM']).map(
              (country_code) => ({ country_code })
            ),
          };
        }
        if (query.includes('StripeCountries')) {
          return {
            supported_payment_systems: [{ country: 'CA' }],
          };
        }
        return {};
      }),
    };

    const service = new InventoryItemsService(
      hasuraSystemService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );

    return {
      service,
      hasura: hasuraSystemService,
      buildWhere: (params: Record<string, unknown>) =>
        (service as any).buildInventoryCatalogWhere({
          is_active: true,
          include_unavailable: false,
          ...params,
        }),
      whereJson: (result: { where: Record<string, unknown> }) =>
        JSON.stringify(result.where),
    };
  }

  function hasCountryEq(whereJson: string, country: string): boolean {
    return whereJson.includes(`"country":{"_eq":"${country}"}`);
  }

  it('skips caller geo when business_location_id is set', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({
      business_location_id: 'loc-cm-1',
      country_code: 'CA',
      state: 'Ontario',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"business_location_id":{"_eq":"loc-cm-1"}');
    expect(hasCountryEq(json, 'CA')).toBe(false);
    expect(json).not.toContain('"state":{"_eq":"Ontario"}');
  });

  it('applies caller geo when browsing without business_location_id', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({
      country_code: 'CA',
      state: 'Ontario',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(hasCountryEq(json, 'CA')).toBe(true);
    expect(json).toContain('"state":{"_eq":"Ontario"}');
  });

  it('skips caller geo for owner preview even without business_location_id', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({
      country_code: 'CA',
      ownerPreview: true,
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(hasCountryEq(json, 'CA')).toBe(false);
  });

  it('uses lexical name/sku/brand match when searchTextQuery is set', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({ searchTextQuery: 'phone' });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"_ilike":"%phone%"');
    expect(json).toContain('"name"');
    expect(json).toContain('"sku"');
    expect(json).toContain('"_in":["CA","CM"]');
  });

  it('matches location or business name when storeNameQuery is set', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({ storeNameQuery: 'Acme' });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"_ilike":"%Acme%"');
    expect(json).toContain('"business_location"');
    expect(json).toContain('"business"');
  });

  it('restricts the catalog to one business when business_id is set', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({ business_id: '  biz-credit-1  ' });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"id":{"_eq":"biz-credit-1"}');
  });

  it('does not filter by business id when business_id is blank', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({ business_id: '   ' });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).not.toContain('"id":{"_eq":');
  });

  it('excludes export listings from the default local catalog', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({ country_code: 'CA', state: 'Ontario' });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"export_available":{"_eq":false}');
    expect(json).not.toContain('"export_markets"');
  });

  it('returns unsupported when export-only is requested without a viewer country', async () => {
    const { buildWhere } = createService();
    await expect(buildWhere({ export_only: true })).resolves.toEqual({
      unsupported: true,
    });
  });

  it('returns unsupported when the export-only destination market is not onboarded', async () => {
    const { buildWhere } = createService({ validateLocationSupport: false });
    await expect(
      buildWhere({ export_only: true, country_code: 'XX' })
    ).resolves.toEqual({ unsupported: true });
  });

  it('lists exports for an active country whose local delivery is off', async () => {
    const { buildWhere, whereJson } = createService({
      validateLocationSupport: false,
      exportMarket: true,
    });
    const built = await buildWhere({
      export_only: true,
      country_code: 'cd',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"export_markets":{"country_code":{"_eq":"CD"}}');
    expect(json).toContain(
      '"business_location":{"address":{"country":{"_neq":"CD"}}}'
    );
    expect(hasCountryEq(json, 'CD')).toBe(false);
    expect(json).not.toContain('is_cooked_food');
    expect(json).not.toContain(FOOD_CATEGORY_NAME);
  });

  it('keeps a shop search on local non-food goods', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({
      country_code: 'CA',
      searchTextQuery: 'phone',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"export_available":{"_eq":false}');
    expect(json).toContain('"is_cooked_food":{"_eq":true}');
    expect(json).toContain(`"name":{"_eq":"${FOOD_CATEGORY_NAME}"}`);
    expect(json).not.toContain('"export_markets"');
  });

  it('searches export listings when the viewer market has no local delivery', async () => {
    const { buildWhere, whereJson } = createService({
      validateLocationSupport: false,
      exportMarket: true,
    });
    const built = await buildWhere({
      includeExportInSearch: true,
      country_code: 'CD',
      searchTextQuery: 'phone',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"export_markets":{"country_code":{"_eq":"CD"}}');
    expect(json).not.toContain('"export_available":{"_eq":false}');
    expect(json).toContain(
      '"business_location":{"address":{"country":{"_neq":"CD"}}}'
    );
  });

  it('stays unsupported when local delivery is off and export search was not requested', async () => {
    const { buildWhere, hasura } = createService({
      validateLocationSupport: false,
      exportMarket: true,
    });

    await expect(buildWhere({ country_code: 'CD', state: 'Kinshasa' })).resolves.toEqual({
      unsupported: true,
    });
    const queries = hasura.executeQuery.mock.calls.map((call) => String(call[0]));
    expect(queries.some((query) => query.includes('ValidateExportMarket'))).toBe(false);
  });

  it('stays unsupported when the export destination itself is not active', async () => {
    const { buildWhere } = createService({
      validateLocationSupport: false,
      exportMarket: false,
    });

    await expect(
      buildWhere({
        includeExportInSearch: true,
        country_code: 'CD',
        searchTextQuery: 'phone',
      })
    ).resolves.toEqual({ unsupported: true });
  });

  it('fails closed when the export-market lookup throws', async () => {
    const { buildWhere } = createService({
      validateLocationSupport: false,
      exportMarketThrows: true,
    });

    await expect(
      buildWhere({ export_only: true, country_code: 'CD' })
    ).resolves.toEqual({ unsupported: true });
  });

  it('does not open an export search for a blank country', async () => {
    const { buildWhere } = createService({
      validateLocationSupport: false,
      exportMarket: true,
    });

    await expect(
      buildWhere({ includeExportInSearch: true, country_code: '   ' })
    ).resolves.toEqual({ unsupported: true });
    await expect(
      buildWhere({ export_only: true, country_code: '  ' })
    ).resolves.toEqual({ unsupported: true });
  });

  it('scopes export-only listings to export_available items for the viewer market', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({
      export_only: true,
      country_code: 'ca',
      state: 'Ontario',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"export_available":{"_eq":true}');
    expect(json).toContain('"export_markets":{"country_code":{"_eq":"CA"}}');
    // Destination market is never used as an _eq on the seller location
    // (that would list local sellers). It is used as _neq so local sellers
    // are excluded. hasCountryEq only matches _eq, so it stays false.
    expect(json).toContain(
      '"business_location":{"address":{"country":{"_neq":"CA"}}}'
    );
    expect(hasCountryEq(json, 'CA')).toBe(false);
    expect(json).not.toContain('"state":{"_eq":"Ontario"}');
  });

  it('excludes export-only items whose home business location is in the destination market', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({
      export_only: true,
      country_code: 'GA',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"export_available":{"_eq":true}');
    expect(json).toContain('"export_markets":{"country_code":{"_eq":"GA"}}');
    expect(json).toContain(
      '"business_location":{"address":{"country":{"_neq":"GA"}}}'
    );
    expect(hasCountryEq(json, 'GA')).toBe(false);
  });

  it('trims and uppercases the destination before excluding local sellers', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({
      export_only: true,
      country_code: ' ga ',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"export_markets":{"country_code":{"_eq":"GA"}}');
    expect(json).toContain(
      '"business_location":{"address":{"country":{"_neq":"GA"}}}'
    );
    expect(json).not.toContain(' ga ');
    expect(json).not.toContain('"ga"');
  });

  it('returns unsupported for a blank export destination', async () => {
    const { buildWhere } = createService();
    await expect(
      buildWhere({ export_only: true, country_code: '   ' })
    ).resolves.toEqual({ unsupported: true });
  });

  it('trims the destination when local delivery is off', async () => {
    const { buildWhere, whereJson } = createService({
      validateLocationSupport: false,
      exportMarket: true,
    });
    const built = await buildWhere({
      includeExportInSearch: true,
      country_code: ' cd ',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"_neq":"CD"');
    expect(json).toContain('"export_markets":{"country_code":{"_eq":"CD"}}');
    expect(json).not.toContain(' cd ');
  });

  it('includes matching export listings in search without dropping local stock', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({
      includeExportInSearch: true,
      country_code: 'ca',
      state: 'Ontario',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"_or"');
    expect(json).toContain('"export_available":{"_eq":false}');
    expect(json).toContain('"export_available":{"_eq":true}');
    expect(json).toContain('"export_markets":{"country_code":{"_eq":"CA"}}');
    expect(json).toContain('"state":{"_eq":"Ontario"}');
    // Local stock still scopes _eq to the viewer country; the export branch
    // of the same _or excludes sellers in that destination.
    expect(json).toContain('"country":{"_eq":"CA"}');
    expect(json).toContain(
      '"business_location":{"address":{"country":{"_neq":"CA"}}}'
    );
  });

  it('excludes destination-market sellers from the export branch of combined search', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({
      includeExportInSearch: true,
      country_code: 'CM',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).toContain('"_or"');
    expect(json).toContain('"export_available":{"_eq":false}');
    expect(json).toContain('"country":{"_eq":"CM"}');
    expect(json).toContain('"export_available":{"_eq":true}');
    expect(json).toContain('"export_markets":{"country_code":{"_eq":"CM"}}');
    expect(json).toContain(
      '"business_location":{"address":{"country":{"_neq":"CM"}}}'
    );
  });

  describe('origin_country (exports by origin)', () => {
    it('lists export items from the origin country with any destination, ignoring the viewer market', async () => {
      const { buildWhere, whereJson, hasura } = createService({ exportMarket: false });
      const built = await buildWhere({
        export_only: true,
        origin_country: 'ca',
        country_code: 'CM',
        state: 'Littoral',
      });

      expect(built).toHaveProperty('where');
      const json = whereJson(built as { where: Record<string, unknown> });
      expect(json).toContain('"export_available":{"_eq":true}');
      expect(json).toContain('"export_markets":{"country_code":{"_is_null":false}}');
      expect(json).toContain(
        '"business_location":{"address":{"country":{"_eq":"CA"}}}'
      );
      // The viewer market is not a filter in the From view, including no
      // destination _neq (that belongs only on the Into / country_code path).
      expect(json).not.toContain('"export_markets":{"country_code":{"_eq":"CM"}}');
      expect(json).not.toContain('"country":{"_neq":"CM"}');
      expect(hasCountryEq(json, 'CM')).toBe(false);
      expect(json).not.toContain('"state":{"_eq":"Littoral"}');
      expect(json).toContain('"moderation_status":{"_eq":"approved"}');
      expect(json).toContain('"is_storefront_visible":{"_eq":true}');
      const calls = hasura.executeQuery.mock.calls.map((c: unknown[]) => String(c[0]));
      expect(calls.some((q: string) => q.includes('ValidateExportMarket'))).toBe(false);
    });

    it('works anonymously without a viewer country', async () => {
      const { buildWhere, whereJson } = createService();
      const built = await buildWhere({ export_only: true, origin_country: 'CA' });
      expect(built).toHaveProperty('where');
      expect(whereJson(built as { where: Record<string, unknown> })).toContain(
        '"country":{"_eq":"CA"}'
      );
    });

    it('returns unsupported for a malformed origin code', async () => {
      const { buildWhere } = createService();
      await expect(
        buildWhere({ export_only: true, origin_country: 'CAN' })
      ).resolves.toEqual({ unsupported: true });
      await expect(
        buildWhere({ export_only: true, origin_country: '1!' })
      ).resolves.toEqual({ unsupported: true });
    });

    it('keeps the destination-market where byte-identical when origin_country is absent or blank', async () => {
      const a = createService();
      const b = createService();
      const without = await a.buildWhere({ export_only: true, country_code: 'CA' });
      const blank = await b.buildWhere({
        export_only: true,
        country_code: 'CA',
        origin_country: '  ',
      });
      expect(JSON.stringify(blank)).toEqual(JSON.stringify(without));
      expect(JSON.stringify(without)).toContain(
        '"export_markets":{"country_code":{"_eq":"CA"}}'
      );
    });

    it('ignores origin_country without export_only (local catalog unchanged)', async () => {
      const a = createService();
      const b = createService();
      const local = await a.buildWhere({ country_code: 'CA' });
      const withOrigin = await b.buildWhere({ country_code: 'CA', origin_country: 'CM' });
      expect(JSON.stringify(withOrigin)).toEqual(JSON.stringify(local));
    });

    it('origin picker scope: every export item with a destination, no origin or viewer filter', async () => {
      const { buildWhere, whereJson } = createService();
      const built = await buildWhere({ export_only: true, exportAnyOrigin: true });
      const json = whereJson(built as { where: Record<string, unknown> });
      expect(json).toContain('"export_markets":{"country_code":{"_is_null":false}}');
      expect(json).not.toContain('"address"');
    });

    it('getExportOrigins summarizes rows from the export scope', async () => {
      const { service, hasura } = createService();
      hasura.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('ExportOriginRows')) {
          return {
            business_inventory: [
              {
                item_id: 'i1',
                business_location: { business_id: 'b1', address: { country: 'CA' } },
                item: { export_markets: [{ country_code: 'CM' }, { country_code: 'GA' }] },
              },
              {
                item_id: 'i2',
                business_location: { business_id: 'b2', address: { country: 'CA' } },
                item: { export_markets: [{ country_code: 'CD' }] },
              },
              {
                item_id: 'i3',
                business_location: { business_id: 'b3', address: { country: 'CM' } },
                item: { export_markets: [{ country_code: 'CA' }] },
              },
            ],
          };
        }
        return {};
      });
      await expect(service.getExportOrigins()).resolves.toEqual([
        {
          country_code: 'CA',
          item_count: 2,
          business_count: 2,
          destination_codes: ['CD', 'CM', 'GA'],
        },
        { country_code: 'CM', item_count: 1, business_count: 1, destination_codes: ['CA'] },
      ]);
    });
  });

  it('does not apply the default export exclude on store or wishlist rails', async () => {
    const { buildWhere, whereJson } = createService();
    const built = await buildWhere({
      includeExportListings: true,
      country_code: 'CA',
    });

    expect(built).toHaveProperty('where');
    const json = whereJson(built as { where: Record<string, unknown> });
    expect(json).not.toContain('"export_available":{"_eq":false}');
    expect(json).not.toContain('"export_markets"');
  });
});

describe('InventoryItemsService.resolveSemanticSearch', () => {
  it('falls back instead of throwing when embeddings fail', async () => {
    const itemEmbeddingService = {
      normalizeSearchQuery: (q: string) => q.trim(),
      isEmbeddingsSearchEnabled: () => true,
      embedSearchQuery: jest.fn().mockRejectedValue(new Error('OpenAI down')),
      hasAnyItemEmbeddings: jest.fn().mockResolvedValue(true),
    };
    const service = new InventoryItemsService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      itemEmbeddingService as any,
      {} as any
    );

    const result = await (service as any).resolveSemanticSearch('phone');
    expect(result).toEqual({ fallback: true });
  });

  it('falls back to lexical search when no catalog embeddings exist', async () => {
    const itemEmbeddingService = {
      normalizeSearchQuery: (q: string) => q.trim(),
      isEmbeddingsSearchEnabled: () => true,
      hasAnyItemEmbeddings: jest.fn().mockResolvedValue(false),
      embedSearchQuery: jest.fn(),
    };
    const service = new InventoryItemsService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      itemEmbeddingService as any,
      {} as any
    );

    const result = await (service as any).resolveSemanticSearch('phone');
    expect(result).toEqual({ fallback: true });
    expect(itemEmbeddingService.embedSearchQuery).not.toHaveBeenCalled();
  });

  it('uses lexical search when embeddings search is disabled', async () => {
    const itemEmbeddingService = {
      normalizeSearchQuery: (q: string) => q.trim(),
      isEmbeddingsSearchEnabled: () => false,
      hasAnyItemEmbeddings: jest.fn(),
      embedSearchQuery: jest.fn(),
    };
    const service = new InventoryItemsService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      itemEmbeddingService as any,
      {} as any
    );

    const result = await (service as any).resolveSemanticSearch('phone');
    expect(result).toEqual({ fallback: true });
    expect(itemEmbeddingService.hasAnyItemEmbeddings).not.toHaveBeenCalled();
  });
});

describe('InventoryItemsService food catalog helpers', () => {
  function createService() {
    const hasuraSystemService = {
      executeQuery: jest.fn().mockImplementation(async (query: string) => {
        if (query.includes('GetSupportedCountryCodes')) {
          return {
            supported_country_states: [{ country_code: 'CM' }],
          };
        }
        return {};
      }),
    };
    const service = new InventoryItemsService(
      hasuraSystemService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    return {
      service,
      buildWhere: (params: Record<string, unknown>) =>
        (service as any).buildInventoryCatalogWhere({
          is_active: true,
          include_unavailable: false,
          ...params,
        }),
    };
  }

  function foodRow(overrides: Record<string, unknown> = {}) {
    return {
      id: 'inv-food',
      item: {
        item_sub_category: { item_category: { name: FOOD_CATEGORY_NAME } },
      },
      business_location: { address: { country: 'CM' } },
      food_settings: [
        {
          marked_unavailable_at: null,
          availability_slots: [
            { day_of_week: 1, start_time: '12:30:00', end_time: '16:00:00' },
          ],
        },
      ],
      ...overrides,
    };
  }

  it('adds an exact cooked-food category filter when food_only is set', async () => {
    const { buildWhere } = createService();
    const built = await buildWhere({ food_only: true });

    expect(built).toHaveProperty('where');
    const json = JSON.stringify(
      (built as { where: Record<string, unknown> }).where
    );
    expect(json).toContain(`"name":{"_eq":"${FOOD_CATEGORY_NAME}"}`);
    expect(json).toContain('"export_available":{"_eq":false}');
    expect(json).not.toContain('"is_cooked_food"');
  });

  it('excludes cooked food from the shop catalog when food_only is off', async () => {
    const { buildWhere } = createService();
    const built = await buildWhere({ food_only: false });
    const json = JSON.stringify(
      (built as { where: Record<string, unknown> }).where
    );

    expect(json).toContain('"_not"');
    expect(json).toContain('"is_cooked_food":{"_eq":true}');
    expect(json).toContain(`"name":{"_eq":"${FOOD_CATEGORY_NAME}"}`);
    expect(json).toContain('"export_available":{"_eq":false}');
  });

  it('keeps cooked food and exports off a public store page', async () => {
    const { buildWhere } = createService();
    const built = await buildWhere({
      business_location_id: 'loc-1',
      country_code: 'CA',
    });
    const json = JSON.stringify(
      (built as { where: Record<string, unknown> }).where
    );

    expect(json).toContain('"_not"');
    expect(json).toContain('"export_available":{"_eq":false}');
    expect(json).not.toContain('"country":{"_eq":"CA"}');
  });

  it('keeps meals on a public food store and still drops exports', async () => {
    const { buildWhere } = createService();
    const built = await buildWhere({
      business_location_id: 'loc-1',
      country_code: 'CA',
      food_only: true,
    });
    const json = JSON.stringify(
      (built as { where: Record<string, unknown> }).where
    );

    expect(json).toContain('"export_available":{"_eq":false}');
    expect(json).toContain(`"name":{"_eq":"${FOOD_CATEGORY_NAME}"}`);
    expect(json).not.toContain('"is_cooked_food"');
    expect(json).not.toContain('"country":{"_eq":"CA"}');
  });

  it('leaves meals and exports on an owner preview of their store', async () => {
    const { buildWhere } = createService();
    const built = await buildWhere({
      ownerPreview: true,
      business_location_id: 'loc-1',
      country_code: 'CA',
    });
    const json = JSON.stringify(
      (built as { where: Record<string, unknown> }).where
    );

    expect(json).not.toContain('export_available');
    expect(json).not.toContain('is_cooked_food');
    expect(json).not.toContain(FOOD_CATEGORY_NAME);
    expect(json).not.toContain('"country":{"_eq":"CA"}');
  });

  it('attaches availability only to cooked-food rows', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-08-24T12:00:00.000Z'));
    const { service } = createService();
    const electronics = {
      id: 'inv-retail',
      item: {
        item_sub_category: { item_category: { name: 'Electronics' } },
      },
    };

    const [food, retail] = (service as any).attachFoodAvailability([
      foodRow(),
      electronics,
    ]);

    expect(food.food_availability?.is_available_now).toBe(true);
    expect(retail.food_availability).toBeUndefined();
    jest.useRealTimers();
  });

  it('ranks dishes being served now ahead of closed or sold-out rows', () => {
    const { service } = createService();
    const closed = {
      id: 'closed',
      food_availability: { is_available_now: false },
    };
    const open = {
      id: 'open',
      food_availability: { is_available_now: true },
    };
    const soldOut = {
      id: 'sold-out',
      food_availability: { is_available_now: false },
    };

    const actual = (service as any).sortOpenFoodFirst([closed, open, soldOut]);

    expect(actual.map((row: { id: string }) => row.id)).toEqual([
      'open',
      'closed',
      'sold-out',
    ]);
  });
});

describe('InventoryItemsService.clampInventoryListLimit', () => {
  it('defaults and caps public catalog page size', () => {
    const service = new InventoryItemsService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    const clamp = (limit?: number) =>
      (service as any).clampInventoryListLimit(limit);

    expect(clamp(undefined)).toBe(20);
    expect(clamp(0)).toBe(20);
    expect(clamp(12)).toBe(12);
    expect(clamp(200)).toBe(50);
  });
});

describe('InventoryItemsService.getInventoryItems export flags', () => {
  function createService() {
    const hasuraUser = {
      getUser: jest.fn().mockRejectedValue(new Error('anonymous')),
    };
    const itemEmbeddingService = {
      normalizeSearchQuery: (q: string) => q.trim(),
      isEmbeddingsSearchEnabled: () => false,
    };
    const service = new InventoryItemsService(
      {} as any,
      hasuraUser as any,
      {} as any,
      {} as any,
      itemEmbeddingService as any,
      {} as any
    );
    const buildWhere = jest
      .spyOn(service as any, 'buildInventoryCatalogWhere')
      .mockResolvedValue({ where: { _and: [] } });
    jest
      .spyOn(service as any, 'countDistinctCatalogItemIds')
      .mockResolvedValue(0);
    return { service, buildWhere };
  }

  it('wires export_only, search, and store rails to the catalog where-builder', async () => {
    const { service, buildWhere } = createService();
    jest
      .spyOn(service as any, 'fetchAllCatalogInventoryRows')
      .mockResolvedValue([]);
    jest.spyOn(service, 'getTopInventoryStores').mockResolvedValue([]);

    await service.getInventoryItems({
      export_only: true,
      country_code: 'CA',
    });
    await service.getInventoryItems({
      search: 'phone',
      country_code: 'CA',
    });
    await service.getInventoryItems({
      business_location_id: 'loc-1',
      country_code: 'CA',
    });

    expect(buildWhere.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        export_only: true,
        includeExportInSearch: false,
        includeExportListings: false,
      })
    );
    expect(buildWhere.mock.calls[1][0]).toEqual(
      expect.objectContaining({
        export_only: false,
        includeExportInSearch: false,
        includeExportListings: false,
        searchTextQuery: 'phone',
      })
    );
    expect(buildWhere.mock.calls[2][0]).toEqual(
      expect.objectContaining({
        export_only: false,
        includeExportInSearch: false,
        storeNameQuery: 'phone',
      })
    );
    expect(buildWhere.mock.calls[3][0]).toEqual(
      expect.objectContaining({
        includeExportListings: false,
        export_only: false,
        includeExportInSearch: false,
      })
    );
  });

  it('countCatalogMatches keeps the export-only scope and ignores the search export union', async () => {
    const { service, buildWhere } = createService();
    await service.countCatalogMatches(
      { search: 'phone', export_only: true, country_code: 'CD' },
      { searchTextQuery: 'phone' }
    );
    await service.countCatalogMatches(
      { search: 'phone', country_code: 'CA' },
      { searchTextQuery: 'phone' }
    );
    expect(buildWhere.mock.calls[0][0]).toEqual(
      expect.objectContaining({ export_only: true, includeExportInSearch: false })
    );
    expect(buildWhere.mock.calls[1][0]).toEqual(
      expect.objectContaining({ export_only: false, includeExportInSearch: false })
    );
  });

  it('pages export_only via Hasura limit/offset and skips fetch-all', async () => {
    const { service } = createService();
    jest
      .spyOn(service as any, 'countDistinctCatalogItemIds')
      .mockResolvedValue(30);
    const fetchAll = jest
      .spyOn(service as any, 'fetchAllCatalogInventoryRows')
      .mockResolvedValue([]);
    const fetchPage = jest
      .spyOn(service as any, 'fetchExportCatalogPage')
      .mockResolvedValue([
        {
          id: 'inv-1',
          item_id: 'item-1',
          selling_price: 10,
          item: { id: 'item-1', name: 'Export tea', item_tags: [] },
          business_location: { id: 'loc-1' },
        },
      ]);
    jest
      .spyOn(service as any, 'attachPaymentsEnabledToItemsAsync')
      .mockImplementation(async (items: unknown[]) => items);
    jest
      .spyOn(service as any, 'getViewCountsByInventoryIds')
      .mockResolvedValue({});
    jest
      .spyOn(service as any, 'getActiveDealsByInventoryIds')
      .mockResolvedValue({});
    jest
      .spyOn(service as any, 'attachRatingAggregates')
      .mockImplementation(async (items: unknown[]) => items);
    jest
      .spyOn(service as any, 'attachLikeState')
      .mockImplementation(async (items: unknown[]) => items);

    const result = await service.getInventoryItems({
      export_only: true,
      country_code: 'CM',
      page: 2,
      limit: 24,
    });

    expect(fetchAll).not.toHaveBeenCalled();
    expect(fetchPage).toHaveBeenCalledWith(expect.anything(), 24, 24);
    expect(result.total).toBe(30);
    expect(result.totalPages).toBe(2);
    expect(result.page).toBe(2);
    expect(result.items).toHaveLength(1);
  });

  it('pages exports with the clamped limit and does not fetch the whole catalog', async () => {
    const { service } = createService();
    jest.spyOn(service as any, 'countDistinctCatalogItemIds').mockResolvedValue(100);
    const fetchAll = jest
      .spyOn(service as any, 'fetchAllCatalogInventoryRows')
      .mockResolvedValue([]);
    const fetchPage = jest
      .spyOn(service as any, 'fetchExportCatalogPage')
      .mockResolvedValue([]);
    stubExportHydration(service);
    const cases: Array<[number | undefined, number]> = [
      [undefined, 20],
      [0, 20],
      [-3, 20],
      [Number.NaN, 20],
      [Number.POSITIVE_INFINITY, 20],
      [999, 50],
      [24.9, 24],
    ];

    for (const [limit, expected] of cases) {
      fetchPage.mockClear();
      const result = await service.getInventoryItems({
        export_only: true,
        country_code: 'CM',
        page: 2,
        ...(limit === undefined ? {} : { limit }),
      });
      expect(fetchPage).toHaveBeenCalledWith(expect.anything(), expected, expected);
      expect(result.limit).toBe(expected);
      expect(result.page).toBe(2);
      expect(result.totalPages).toBe(Math.ceil(100 / expected));
    }
    expect(fetchAll).not.toHaveBeenCalled();
  });

  it('does not fetch an export page when nothing matches', async () => {
    const { service } = createService();
    const fetchAll = jest.spyOn(service as any, 'fetchAllCatalogInventoryRows');
    const fetchPage = jest.spyOn(service as any, 'fetchExportCatalogPage');

    const result = await service.getInventoryItems({
      export_only: true,
      country_code: 'CM',
      page: 3,
      limit: 24,
    });

    expect(fetchPage).not.toHaveBeenCalled();
    expect(fetchAll).not.toHaveBeenCalled();
    expect(result).toMatchObject({ items: [], total: 0, page: 3, limit: 24, totalPages: 0 });
  });

  it('returns an empty later page without loading every export', async () => {
    const { service } = createService();
    jest.spyOn(service as any, 'countDistinctCatalogItemIds').mockResolvedValue(30);
    const fetchAll = jest
      .spyOn(service as any, 'fetchAllCatalogInventoryRows')
      .mockResolvedValue([{ id: 'should-not-load' }]);
    const fetchPage = jest.spyOn(service as any, 'fetchExportCatalogPage').mockResolvedValue([]);
    stubExportHydration(service);

    const result = await service.getInventoryItems({
      export_only: true,
      country_code: 'CM',
      page: 5,
      limit: 24,
    });

    expect(fetchAll).not.toHaveBeenCalled();
    expect(fetchPage).toHaveBeenCalledWith(expect.anything(), 24, 96);
    expect(result).toMatchObject({ items: [], total: 30, page: 5, limit: 24, totalPages: 2 });
  });

  it('keeps one listing and drops export items that have no inventory', () => {
    const { service } = createService();
    const rows = (service as any).flattenExportPageRows([
      null,
      {},
      { business_inventories: [] },
      { business_inventories: [null] },
      { business_inventories: [{ id: 'inv-1' }, { id: 'inv-extra' }] },
      { business_inventories: [{ id: 'inv-keep' }] },
    ]);

    expect(rows).toEqual([{ id: 'inv-1' }, { id: 'inv-keep' }]);
  });

  it('does not treat a blank location id as a store export rail', async () => {
    const { service, buildWhere } = createService();

    await service.getInventoryItems({
      business_location_id: '   ',
      country_code: 'CM',
    });
    await service.getInventoryItems({
      business_location_id: '',
      country_code: 'CM',
    });

    expect(buildWhere.mock.calls[0][0]).toEqual(
      expect.objectContaining({ includeExportListings: false, export_only: false })
    );
    expect(buildWhere.mock.calls[1][0]).toEqual(
      expect.objectContaining({ includeExportListings: false })
    );
  });
});

function stubExportHydration(service: { [key: string]: unknown }): void {
  const asAny = service as any;
  jest
    .spyOn(asAny, 'attachPaymentsEnabledToItemsAsync')
    .mockImplementation(async (items: unknown[]) => items);
  jest.spyOn(asAny, 'getViewCountsByInventoryIds').mockResolvedValue({});
  jest.spyOn(asAny, 'getActiveDealsByInventoryIds').mockResolvedValue({});
  jest
    .spyOn(asAny, 'attachRatingAggregates')
    .mockImplementation(async (items: unknown[]) => items);
  jest.spyOn(asAny, 'attachLikeState').mockImplementation(async (items: unknown[]) => items);
}

describe('InventoryItemsService.getSimilarInventoryItems', () => {
  it('keeps similar suggestions in the same export vs local catalog', async () => {
    let similarWhere: Record<string, unknown> | undefined;
    const hasuraSystemService = {
      executeQuery: jest.fn().mockImplementation(async (query: string, vars: any) => {
        if (query.includes('GetItemTags')) {
          return {
            business_inventory_by_pk: {
              item_id: 'item-1',
              item: {
                export_available: true,
                item_tags: [{ tag_id: 'tag-1' }],
              },
            },
          };
        }
        if (query.includes('GetSimilarInventoryItems')) {
          similarWhere = vars.where;
          return { business_inventory: [] };
        }
        if (query.includes('StripeCountries')) {
          return { supported_payment_systems: [{ country: 'CA' }] };
        }
        return {};
      }),
    };
    const service = new InventoryItemsService(
      hasuraSystemService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );

    await service.getSimilarInventoryItems('inv-1');

    expect(JSON.stringify(similarWhere)).toContain(
      '"export_available":{"_eq":true}'
    );
  });
});

describe('InventoryItemsService.getInventoryItemById', () => {
  it('rethrows unexpected errors as 500 and keeps the original cause', async () => {
    const cause = new Error('graphql validation failed');
    const service = new InventoryItemsService(
      { executeQuery: jest.fn().mockRejectedValue(cause) } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );

    await expect(
      service.getInventoryItemById('11111111-1111-1111-1111-111111111111')
    ).rejects.toMatchObject({
      message: 'Failed to fetch inventory item',
      cause,
    });
  });
});

describe('InventoryItemsService.attachStoreFulfillment (item page)', () => {
  const locationId = '11111111-1111-4111-8111-111111111111';
  const momoKey = 'momo_pay_now_delivery_enabled';

  function baseItem(overrides?: Record<string, unknown>, itemOverrides?: Record<string, unknown>) {
    return {
      id: 'inv-1',
      business_location_id: locationId,
      business_location: { pay_at_confirm: false, address: { country: ' cm ' } },
      item: { pay_at_pickup_enabled: true, export_available: false, ...itemOverrides },
      ...overrides,
    } as any;
  }

  function setup(options?: {
    pod?: unknown[];
    cooked?: unknown[];
    cookedPickup?: unknown[];
    pickup?: unknown[];
    flags?: unknown[];
    rail?: 'stripe' | 'mobile_money';
    fail?: boolean;
  }) {
    const hasura = {
      executeQuery: jest.fn(async (query: string) => {
        if (options?.fail) throw new Error('boom');
        if (!query.includes('ItemStoreFulfillment')) return {};
        return {
          any_item: [{ id: 'a' }],
          pod_item: options?.pod ?? [],
          cooked_item: options?.cooked ?? [],
          pickup_item: options?.pickup ?? [{ id: 'p' }],
          cooked_pickup_item: options?.cookedPickup ?? [],
          application_configurations: options?.flags ?? [],
        };
      }),
    };
    const paymentRouting = {
      resolveOrderRail: jest.fn(async () => ({ rail: options?.rail ?? 'mobile_money' })),
    };
    const service = new InventoryItemsService(
      hasura as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      undefined,
      undefined,
      paymentRouting as any
    );
    return { service: service as any, hasura };
  }

  it('marks a store with only pickup items as not delivering (one query)', async () => {
    const { service, hasura } = setup();
    const out = await service.attachStoreFulfillment(baseItem(), false);
    expect(out.store_fulfillment).toEqual({ delivery: false, pickup: true, eat_in: false });
    const calls = hasura.executeQuery.mock.calls.filter((c: any[]) =>
      String(c[0]).includes('ItemStoreFulfillment')
    );
    expect(calls).toHaveLength(1);
    expect(calls[0][1].country).toBe('CM');
  });

  it('reports delivery when the market flag, card rail, pay on delivery or cooked food allow it', async () => {
    const flag = [{ config_key: momoKey, country_code: null, boolean_value: true }];
    expect((await setup({ flags: flag }).service.attachStoreFulfillment(baseItem(), false)).store_fulfillment.delivery).toBe(true);
    expect((await setup({ rail: 'stripe' }).service.attachStoreFulfillment(baseItem(), false)).store_fulfillment.delivery).toBe(true);
    expect((await setup({ pod: [{ id: 'x' }] }).service.attachStoreFulfillment(baseItem(), false)).store_fulfillment.delivery).toBe(true);
    expect((await setup({ cooked: [{ id: 'x' }] }).service.attachStoreFulfillment(baseItem(), false)).store_fulfillment.delivery).toBe(true);
  });

  it('keeps eat-in when the store has cooked pickup items', async () => {
    const out = await setup({ cookedPickup: [{ id: 'c' }] }).service.attachStoreFulfillment(baseItem(), false);
    expect(out.store_fulfillment.eat_in).toBe(true);
  });

  it('does no lookup when the item does not offer pickup, is an export item, or in owner preview', async () => {
    for (const [item, preview] of [
      [baseItem(undefined, { pay_at_pickup_enabled: false }), false],
      [baseItem(undefined, { export_available: true }), false],
      [baseItem(), true],
    ] as const) {
      const { service, hasura } = setup();
      const out = await service.attachStoreFulfillment(item, preview);
      expect(out.store_fulfillment).toBeUndefined();
      expect(hasura.executeQuery).not.toHaveBeenCalled();
    }
  });

  it('leaves the item untouched when the lookup fails', async () => {
    const item = baseItem();
    const out = await setup({ fail: true }).service.attachStoreFulfillment(item, false);
    expect(out).toBe(item);
    expect(out.store_fulfillment).toBeUndefined();
  });
});

describe('InventoryItemsService.getInventoryStoreById', () => {
  const locationId = '11111111-1111-4111-8111-111111111111';

  function createService() {
    const hasuraSystemService = {
      executeQuery: jest.fn(),
    };
    const service = new InventoryItemsService(
      hasuraSystemService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    return { service, hasuraSystemService };
  }

  it('returns null without querying Hasura for a truncated or non-UUID id', async () => {
    const { service, hasuraSystemService } = createService();

    await expect(service.getInventoryStoreById('abcd')).resolves.toBeNull();
    await expect(service.getInventoryStoreById('  ')).resolves.toBeNull();
    await expect(
      service.getInventoryStoreById('not-a-store-id')
    ).resolves.toBeNull();

    expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
  });

  it('queries store details only with validated UUIDs', async () => {
    const { service, hasuraSystemService } = createService();
    hasuraSystemService.executeQuery.mockResolvedValue({
      business_locations: [],
    });

    await expect(service.getInventoryStoreById(locationId)).resolves.toBeNull();

    expect(hasuraSystemService.executeQuery).toHaveBeenCalled();
    const firstCall = hasuraSystemService.executeQuery.mock.calls[0];
    expect(firstCall[0]).toContain('query StoreLocationDetails');
    expect(firstCall[1]).toEqual({ ids: [locationId] });
  });

  it('drops non-UUID ids from StoreLocationDetails variables', async () => {
    const { service, hasuraSystemService } = createService();
    hasuraSystemService.executeQuery.mockResolvedValue({
      business_locations: [],
    });

    await (service as any).fetchStoreLocationDetailsByIds([
      'abcd',
      locationId,
      '',
    ]);

    expect(hasuraSystemService.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('query StoreLocationDetails'),
      { ids: [locationId] }
    );
  });

  function storeLocation(businessId: string) {
    return {
      id: locationId,
      business_id: businessId,
      name: 'Partner Mart',
      is_active: true,
      logo_url: null,
      business: {
        is_verified: true,
        can_accept_orders: true,
        is_storefront_visible: true,
      },
      address: { city: 'Douala' },
    };
  }

  function mockStoreDetail(
    hasuraSystemService: { executeQuery: jest.Mock },
    businessId: string,
    partnerIds: string[]
  ) {
    hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('StoreLocationDetails')) {
        return { business_locations: [storeLocation(businessId)] };
      }
      if (query.includes('ActivePartnerBusinessIds')) {
        return {
          partner_businesses: partnerIds.map((id) => ({ business_id: id })),
        };
      }
      if (query.includes('DistinctCatalogItemCount') || query.includes('CatalogInventoryRowCount')) {
        return {
          business_inventory_aggregate: { aggregate: { count: 2 } },
        };
      }
      return {};
    });
  }

  it('tags a store detail as a partner only when that business is active', async () => {
    const { service, hasuraSystemService } = createService();
    mockStoreDetail(hasuraSystemService, 'biz-partner', ['biz-partner']);

    await expect(service.getInventoryStoreById(locationId)).resolves.toEqual(
      expect.objectContaining({
        business_location_id: locationId,
        business_id: 'biz-partner',
        is_partner: true,
        item_count: 2,
      })
    );

    mockStoreDetail(hasuraSystemService, 'biz-other', ['biz-partner']);
    await expect(service.getInventoryStoreById(locationId)).resolves.toEqual(
      expect.objectContaining({
        business_id: 'biz-other',
        is_partner: false,
      })
    );

    mockStoreDetail(hasuraSystemService, 'biz-partner', []);
    await expect(service.getInventoryStoreById(locationId)).resolves.toEqual(
      expect.objectContaining({
        business_id: 'biz-partner',
        is_partner: false,
      })
    );
  });

  it('counts cooked-food inventory when food_only is set', async () => {
    const { service, hasuraSystemService } = createService();
    mockStoreDetail(hasuraSystemService, 'biz-kitchen', []);
    const buildWhere = jest
      .spyOn(service as any, 'buildInventoryCatalogWhere')
      .mockResolvedValue({ where: { food_lane: true } });
    jest
      .spyOn(service as any, 'countDistinctCatalogItemIds')
      .mockResolvedValue(5);

    await expect(
      service.getInventoryStoreById(locationId, { food_only: true })
    ).resolves.toEqual(
      expect.objectContaining({
        business_location_id: locationId,
        item_count: 5,
      })
    );

    expect(buildWhere).toHaveBeenCalledWith(
      expect.objectContaining({
        business_location_id: locationId,
        food_only: true,
      })
    );
  });

  it('adds store header details from one StoreHeaderDetails query', async () => {
    const hasuraSystemService = { executeQuery: jest.fn() };
    const hasuraUserService = { getUserId: jest.fn().mockReturnValue('22222222-2222-4222-8222-222222222222') };
    const paymentRouting = { resolveOrderRail: jest.fn().mockResolvedValue({ rail: 'mobile_money' }) };
    const deliveryConfig = { getTimezone: jest.fn().mockResolvedValue('Africa/Douala') };
    const service = new InventoryItemsService(
      hasuraSystemService as any,
      hasuraUserService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      undefined,
      undefined,
      paymentRouting as any,
      deliveryConfig as any
    );
    hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('StoreLocationDetails')) {
        const loc = storeLocation('biz-kitchen');
        return { business_locations: [{ ...loc, address: { city: 'Douala', country: 'CM' } }] };
      }
      if (query.includes('ActivePartnerBusinessIds')) return { partner_businesses: [] };
      if (query.includes('DistinctCatalogItemCount') || query.includes('CatalogInventoryRowCount')) {
        return { business_inventory_aggregate: { aggregate: { count: 3 } } };
      }
      if (query.includes('StoreHeaderDetails')) {
        return {
          business_locations_by_pk: {
            phone: ' +237670000000 ',
            email: null,
            operating_hours: { monday: { open: '08:00', close: '21:00' } },
            pay_at_confirm: false,
            address: {
              address_line_1: 'Rue de la Joie',
              city: 'Douala',
              state: 'Littoral',
              country: 'CM',
              latitude: '4.05',
              longitude: 9.7,
            },
          },
          any_item: [{ id: 'a' }],
          pod_item: [],
          cooked_item: [{ id: 'c' }],
          pickup_item: [{ id: 'p' }],
          cooked_pickup_item: [{ id: 'cp' }],
          business_follows: [{ id: 'f' }],
          application_configurations: [],
        };
      }
      return {};
    });
    jest
      .spyOn(service as any, 'buildInventoryCatalogWhere')
      .mockResolvedValue({ where: { lane: true } });

    const store = await service.getInventoryStoreById(locationId, { food_only: true });

    expect(store).toEqual(
      expect.objectContaining({
        phone: '+237670000000',
        email: null,
        address: expect.objectContaining({ line: 'Rue de la Joie', city: 'Douala', latitude: 4.05, longitude: 9.7 }),
        fulfillment: { delivery: true, pickup: true, eat_in: true },
        following: true,
        timezone: 'Africa/Douala',
      })
    );
    expect(typeof store?.is_open_now).toBe('boolean');
    expect(paymentRouting.resolveOrderRail).toHaveBeenCalledWith({ sellerCountry: 'CM', payerCountry: null });
    const headerCalls = hasuraSystemService.executeQuery.mock.calls.filter(([q]: [string]) =>
      q.includes('StoreHeaderDetails')
    );
    expect(headerCalls).toHaveLength(1);
    expect(headerCalls[0][1]).toEqual(
      expect.objectContaining({ withUser: true, country: 'CM', wAny: { lane: true } })
    );
  });

  it('returns following false for guests and survives a header detail failure', async () => {
    const hasuraSystemService = { executeQuery: jest.fn() };
    const hasuraUserService = { getUserId: jest.fn().mockReturnValue('anonymous') };
    const service = new InventoryItemsService(
      hasuraSystemService as any,
      hasuraUserService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('StoreLocationDetails')) return { business_locations: [storeLocation('biz')] };
      if (query.includes('ActivePartnerBusinessIds')) return { partner_businesses: [] };
      if (query.includes('DistinctCatalogItemCount') || query.includes('CatalogInventoryRowCount')) {
        return { business_inventory_aggregate: { aggregate: { count: 1 } } };
      }
      if (query.includes('StoreHeaderDetails')) throw new Error('boom');
      return {};
    });
    jest.spyOn(service as any, 'buildInventoryCatalogWhere').mockResolvedValue({ where: {} });

    const store = await service.getInventoryStoreById(locationId);
    expect(store).toEqual(expect.objectContaining({ business_location_id: locationId, following: false }));
    expect(store?.phone).toBeUndefined();
  });

  it('returns null for food kitchens when counted with the shop lane', async () => {
    const { service, hasuraSystemService } = createService();
    mockStoreDetail(hasuraSystemService, 'biz-kitchen', []);
    jest
      .spyOn(service as any, 'buildInventoryCatalogWhere')
      .mockResolvedValue({ where: { shop_lane: true } });
    jest
      .spyOn(service as any, 'countDistinctCatalogItemIds')
      .mockResolvedValue(0);

    await expect(service.getInventoryStoreById(locationId)).resolves.toBeNull();
  });
});

describe('InventoryItemsService store directory partner filters', () => {
  const locA = {
    business_id: 'biz-partner',
    name: 'Partner Mart',
    city: 'Douala',
    logo_url: null,
    is_verified: true,
    can_accept_orders: true,
    is_storefront_visible: true,
    reliability_tier: 'ok',
  };
  const locB = {
    business_id: 'biz-other',
    name: 'Corner Shop',
    city: 'Yaounde',
    logo_url: null,
    is_verified: false,
    can_accept_orders: true,
    is_storefront_visible: true,
    reliability_tier: 'ok',
  };

  function createService() {
    const service = new InventoryItemsService(
      { executeQuery: jest.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    jest
      .spyOn(service as any, 'resolveInventoryListGeo')
      .mockResolvedValue({ country_code: 'CM', state: null });
    jest
      .spyOn(service as any, 'buildInventoryCatalogWhere')
      .mockResolvedValue({ where: {} });
    jest
      .spyOn(service as any, 'countDistinctCatalogItemsByLocation')
      .mockResolvedValue(
        new Map([
          ['loc-a', 4],
          ['loc-b', 2],
        ])
      );
    jest.spyOn(service as any, 'resolveTopLocationsOrigin').mockResolvedValue(null);
    jest.spyOn(service as any, 'fetchStoreLocationDetailsByIds').mockResolvedValue(
      new Map([
        ['loc-a', locA],
        ['loc-b', locB],
      ])
    );
    jest
      .spyOn(service as any, 'activePartnerBusinessIds')
      .mockResolvedValue(new Set(['biz-partner']));
    return service;
  }

  it('tags partner stores and keeps non-partners on the public rail', async () => {
    const rows = await createService().getTopInventoryStores(20, {
      country_code: 'CM',
    });

    expect(rows).toEqual([
      expect.objectContaining({
        business_location_id: 'loc-a',
        is_partner: true,
      }),
      expect.objectContaining({
        business_location_id: 'loc-b',
        is_partner: false,
      }),
    ]);
  });

  it('drops non-partner stores when partners_only is set', async () => {
    const rows = await createService().getTopInventoryStores(20, {
      country_code: 'CM',
      partners_only: true,
    });

    expect(rows).toEqual([
      expect.objectContaining({
        business_location_id: 'loc-a',
        business_id: 'biz-partner',
        is_partner: true,
      }),
    ]);
  });

  it('limits the directory to cooked food when food_only is set', async () => {
    const service = createService();
    const buildWhere = jest.spyOn(service as any, 'buildInventoryCatalogWhere');

    await service.getTopInventoryStores(20, {
      country_code: 'CM',
      food_only: true,
    });

    expect(buildWhere).toHaveBeenCalledWith(
      expect.objectContaining({ food_only: true, country_code: 'CM' })
    );
  });

  it('filters the directory by store name before partner tagging', async () => {
    const rows = await createService().getTopInventoryStores(20, {
      country_code: 'CM',
      search: 'corner',
    });

    expect(rows).toEqual([
      expect.objectContaining({
        business_location_id: 'loc-b',
        is_partner: false,
      }),
    ]);
  });

  it('keeps a store when the business name matches the search', async () => {
    const service = createService();
    jest.spyOn(service as any, 'fetchStoreLocationDetailsByIds').mockResolvedValue(
      new Map([
        ['loc-a', { ...locA, business_name: 'Groupe BT Retail' }],
        ['loc-b', { ...locB, business_name: 'Other Co' }],
      ])
    );

    const rows = await service.getTopInventoryStores(20, {
      country_code: 'CM',
      search: 'groupe bt',
    });

    expect(rows).toEqual([
      expect.objectContaining({
        business_location_id: 'loc-a',
        is_partner: true,
      }),
    ]);
  });

  it('drops every store when neither the location nor the business name matches', async () => {
    const rows = await createService().getTopInventoryStores(20, {
      country_code: 'CM',
      search: '  pharmacy  ',
    });

    expect(rows).toEqual([]);
  });

  it('does not filter the directory on a blank search', async () => {
    const rows = await createService().getTopInventoryStores(20, {
      country_code: 'CM',
      search: '   ',
    });

    expect(rows.map((row) => row.business_location_id).sort()).toEqual([
      'loc-a',
      'loc-b',
    ]);
  });
});

describe('InventoryItemsService search store union helpers', () => {
  function createService() {
    return new InventoryItemsService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
  }

  it('merges store listings after product matches without duplicates', () => {
    const service = createService() as any;
    const merged = service.mergeCatalogRowsProductFirst(
      [
        { id: 'inv-p1', item_id: 'item-1' },
        { id: 'inv-p2', item_id: 'item-2' },
      ],
      [
        { id: 'inv-p1', item_id: 'item-1' },
        { id: 'inv-s1', item_id: 'item-3' },
        { id: 'inv-s2', item_id: 'item-2' },
      ]
    );

    expect(merged.rows.map((row: { id: string }) => row.id)).toEqual([
      'inv-p1',
      'inv-p2',
      'inv-s1',
    ]);
    expect([...merged.productItemIds].sort()).toEqual(['item-1', 'item-2']);
  });

  it('orders product matches ahead of store-only listings', () => {
    const service = createService() as any;
    const sorted = service.preferProductMatchesFirst(
      [
        { item_id: 'store-only' },
        { item_id: 'product-hit' },
        { item_id: 'another-store' },
      ],
      new Set(['product-hit'])
    );

    expect(sorted.map((row: { item_id: string }) => row.item_id)).toEqual([
      'product-hit',
      'store-only',
      'another-store',
    ]);
  });

  it('keeps a store row with no item id and drops a repeated inventory id', () => {
    const service = createService() as any;
    const merged = service.mergeCatalogRowsProductFirst(
      [{ id: 'inv-p', item_id: '' }],
      [
        { id: 'inv-s', item_id: '' },
        { id: 'inv-s', item_id: 'item-x' },
        { id: 'inv-s2' },
      ]
    );

    expect(merged.rows.map((row: { id: string }) => row.id)).toEqual([
      'inv-p',
      'inv-s',
      'inv-s2',
    ]);
    expect([...merged.productItemIds]).toEqual([]);
  });

  it('leaves ranking order alone when nothing was a product match', () => {
    const service = createService() as any;
    const sorted = [{ item_id: 'b' }, { item_id: 'a' }];

    expect(service.preferProductMatchesFirst(sorted, new Set())).toBe(sorted);
  });

  it('skips the store-name union on a store page, a business filter, similar items, and a blank search', () => {
    const service = createService() as any;

    expect(service.shouldIncludeStoreNameMatches({ hasSearch: true })).toBe(true);
    expect(service.shouldIncludeStoreNameMatches({ hasSearch: false })).toBe(false);
    expect(
      service.shouldIncludeStoreNameMatches({
        hasSearch: true,
        business_location_id: '  loc-1  ',
      })
    ).toBe(false);
    expect(
      service.shouldIncludeStoreNameMatches({
        hasSearch: true,
        business_location_id: '   ',
      })
    ).toBe(true);
    expect(
      service.shouldIncludeStoreNameMatches({ hasSearch: true, business_id: 'biz-1' })
    ).toBe(false);
    expect(
      service.shouldIncludeStoreNameMatches({ hasSearch: true, business_id: '   ' })
    ).toBe(true);
    expect(
      service.shouldIncludeStoreNameMatches({ hasSearch: true, similarItemIds: [] })
    ).toBe(false);
  });

  it('does not repeat a seller already suggested and stops at five', () => {
    const service = createService() as any;
    const suggestions: Array<{ businessId: string; name: string }> = [];
    const seenSellers = new Set(['biz-1', 'biz-2', 'biz-3', 'biz-4']);
    const store = (businessId: string, locationId: string, name: string) => ({
      business_id: businessId,
      business_location_id: locationId,
      name,
      logo_url: null,
    });

    service.appendStoreNameSellerSuggestions({
      stores: [
        store('biz-1', 'loc-1', 'Already'),
        store('', 'loc-x', 'No business'),
        store('biz-5', 'loc-5', 'Fifth'),
        store('biz-6', 'loc-6', 'Sixth'),
      ],
      suggestions,
      seenSellers,
    });

    expect(suggestions).toEqual([
      expect.objectContaining({
        kind: 'seller',
        businessId: 'biz-5',
        businessLocationId: 'loc-5',
        name: 'Fifth',
      }),
    ]);
    expect(seenSellers.has('biz-6')).toBe(false);
  });
});

describe('InventoryItemsService pay-after storefront badge', () => {
  const listing = (location: Record<string, unknown> = {}) => ({
    id: 'inv-1',
    business_location: {
      pay_at_confirm: true,
      address: { country: 'CM' },
      business: { is_storefront_visible: true },
      ...location,
    },
  });

  function createService(options?: {
    flag?: unknown;
    flagThrows?: boolean;
    stripeCountries?: string[];
  }) {
    const executeQuery = jest.fn(async (query: string) => {
      if (query.includes('PayAfterLocationFlag')) {
        if (options?.flagThrows) throw new Error('hasura down');
        const rows =
          options?.flag === undefined ? [] : [{ boolean_value: options.flag }];
        return { application_configurations: rows };
      }
      if (query.includes('StripeCountries')) {
        return {
          supported_payment_systems: (options?.stripeCountries ?? ['CA']).map(
            (country) => ({ country })
          ),
        };
      }
      return {};
    });
    const service = new InventoryItemsService(
      { executeQuery } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    return { service, executeQuery };
  }

  async function badges(
    options?: Parameters<typeof createService>[0],
    location?: Record<string, unknown>
  ) {
    const { service, executeQuery } = createService(options);
    const [row] = await (service as any).attachPaymentsEnabledToItemsAsync([
      listing(location),
    ]);
    return { badge: row.pay_after_confirm_badge as boolean, executeQuery };
  }

  it('shows the badge only when the global kill switch is exactly true', async () => {
    const { badge, executeQuery } = await badges({ flag: true });
    expect(badge).toBe(true);
    const call = executeQuery.mock.calls.find(([query]) =>
      String(query).includes('PayAfterLocationFlag')
    ) as [string, { key: string }];
    expect(call[0]).toContain('country_code: { _is_null: true }');
    expect(call[1]).toEqual({ key: PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY });
  });

  it.each([false, null, 'true', 1, undefined])(
    'hides the badge when boolean_value is %p',
    async (flag) => {
      const { badge } = await badges({ flag });
      expect(badge).toBe(false);
    }
  );

  it('hides the badge when the kill-switch read fails', async () => {
    const { badge } = await badges({ flag: true, flagThrows: true });
    expect(badge).toBe(false);
  });

  it('hides the badge for a Stripe-country location and an unflagged location', async () => {
    const stripe = await badges(
      { flag: true, stripeCountries: ['CA'] },
      { address: { country: ' ca ' } }
    );
    const unflagged = await badges({ flag: true }, { pay_at_confirm: false });
    expect(stripe.badge).toBe(false);
    expect(unflagged.badge).toBe(false);
  });

  it('shows the badge when the location country is missing and the switch is on', async () => {
    expect((await badges({ flag: true }, { address: null })).badge).toBe(true);
  });

  it('keeps an unverified MoMo listing purchasable and a country-less listing closed', async () => {
    const { service } = createService({ stripeCountries: ['CA'] });
    const [open, closed, stripe] = await (
      service as any
    ).attachPaymentsEnabledToItemsAsync([
      listing({
        mobile_payment_phone: { is_verified: false },
        address: { country: 'CM' },
      }),
      listing({
        mobile_payment_phone: null,
        address: { country: '   ' },
      }),
      listing({
        mobile_payment_phone: null,
        address: { country: 'CA' },
      }),
    ]);
    expect(open.payments_enabled).toBe(true);
    expect(closed.payments_enabled).toBe(false);
    expect(stripe.payments_enabled).toBe(true);
  });
});

describe('InventoryItemsService store distance region', () => {
  function service() {
    return new InventoryItemsService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
  }

  const origin = { lat: 4.05, lng: 9.7 };
  const store = {
    country: 'CM',
    state: 'Littoral',
    city: 'Douala',
    latitude: 4.051,
    longitude: 9.708,
  };
  const region = { country: 'CM', state: 'Littoral', city: 'Douala' };

  it('computes meters only when the shopper and store share city, state, and country', () => {
    const meters = (service() as any).metersWithinRegion(
      origin,
      { country: 'CM', state: 'Littoral Region', city: 'Douala City' },
      store
    );
    expect(meters).toEqual(expect.any(Number));
    expect(meters).toBeGreaterThan(0);
  });

  it('gives distance to Douala stores saved under a neighbourhood, and to Yaoundé origins labelled with one', () => {
    const api = service() as any;
    expect(
      api.metersWithinRegion(origin, region, { ...store, city: 'Akwa II' })
    ).toEqual(expect.any(Number));
    expect(
      api.metersWithinRegion(
        { lat: 3.8481, lng: 11.5021 },
        { country: 'CM', state: 'Centre Region', city: 'Elig Belibi' },
        { country: 'CM', state: 'Centre', city: 'Centre ville', latitude: 3.8651, longitude: 11.5227 }
      )
    ).toEqual(expect.any(Number));
  });

  it('returns no distance for a different city, state, or country', () => {
    const api = service() as any;
    // Origin outside Douala and Yaoundé: inside them the coordinates decide the city.
    const kribi = { lat: 2.94, lng: 9.91 };
    expect(
      api.metersWithinRegion(kribi, { ...region, state: 'South', city: 'Nkongsamba' }, { ...store, state: 'South', city: 'Kribi' })
    ).toBeNull();
    expect(
      api.metersWithinRegion(kribi, { ...region, state: 'South', city: 'Kribi' }, { ...store, state: 'Centre', city: 'Kribi' })
    ).toBeNull();
    expect(
      api.metersWithinRegion(
        origin,
        { country: 'CA', state: 'Ontario', city: 'Toronto' },
        store
      )
    ).toBeNull();
  });

  it('returns no distance without an origin, a region, or finite coordinates', () => {
    const api = service() as any;
    expect(api.metersWithinRegion(null, region, store)).toBeNull();
    expect(api.metersWithinRegion(origin, null, store)).toBeNull();
    expect(
      api.metersWithinRegion(origin, region, { ...store, latitude: null })
    ).toBeNull();
    expect(
      api.metersWithinRegion(origin, region, { ...store, longitude: Number.NaN })
    ).toBeNull();
  });

  it('clears a stored distance outside the shopper region', () => {
    const api = service() as any;
    const abroad = {
      id: 'abroad',
      distance_text: '1,200 km',
      duration_text: '14 hours',
      distance_value: 1_200_000,
      business_location: {
        address: {
          country: 'CA',
          state: 'Ontario',
          latitude: 43.6,
          longitude: -79.3,
        },
      },
    };
    const stripped = api.withHaversineDistance(abroad, origin, region);
    expect(stripped.distance_text).toBeUndefined();
    expect(stripped.duration_text).toBeUndefined();
    expect(stripped.distance_value).toBeUndefined();

    const unknownRegion = api.withHaversineDistance(abroad, origin, null);
    expect(unknownRegion.distance_text).toBeUndefined();
    expect(unknownRegion.distance_value).toBeUndefined();
  });

  it('keeps the straight-line meters and does not invent a driving duration', () => {
    const api = service() as any;
    const local = api.withHaversineDistance(
      {
        id: 'local',
        business_location: { address: store },
      },
      origin,
      region
    );
    expect(local.distance_value).toEqual(expect.any(Number));
    expect(local.distance_value).toBeGreaterThan(0);
    expect(local.distance_text).toBeUndefined();
    expect(local.duration_text).toBeUndefined();
    expect(api.fetchGoogleDistances).toBeUndefined();
    expect(api.enrichWithDistanceOnly).toBeUndefined();
  });

  it('ranks same-region stores by distance and hides the rest', () => {
    const api = service() as any;
    const counts = new Map([
      ['near', 1],
      ['far', 8],
      ['tie-low', 2],
      ['tie-high', 9],
      ['abroad', 50],
    ]);
    const address = (
      latitude: number,
      longitude: number,
      country = 'CM',
      state = 'Littoral',
      city = 'Douala'
    ) => ({
      name: latitude.toString(),
      logo_url: null,
      address: { country, state, city, latitude, longitude },
    });
    const byId = new Map([
      ['near', address(4.051, 9.708)],
      ['far', address(4.2, 9.7)],
      ['tie-low', address(4.051, 9.708)],
      ['tie-high', address(4.051, 9.708)],
      ['abroad', address(43.6, -79.3, 'CA', 'Ontario', 'Toronto')],
    ]);

    const ranked = api.rankTopLocationsByOrigin(counts, byId, origin, region, 5);
    expect(ranked.map((row: { id: string }) => row.id)).toEqual([
      'tie-high',
      'tie-low',
      'near',
      'far',
      'abroad',
    ]);
    expect(ranked[0].distance_meters).toEqual(expect.any(Number));
    expect(ranked[4].distance_meters).toBeNull();

    const byCount = api.rankTopLocationsByOrigin(counts, byId, null, region, 5);
    const distances = byCount.map(
      (row: { distance_meters: number | null }) => row.distance_meters
    );
    expect(byCount.map((row: { id: string }) => row.id)[0]).toBe('abroad');
    expect(distances.every((meters: number | null) => meters == null)).toBe(true);
  });
});

describe('InventoryItemsService.storeHeaderDetails', () => {
  const locationId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const momoKey = 'momo_pay_now_delivery_enabled';

  function headerPayload(overrides?: {
    loc?: Record<string, unknown>;
    any?: unknown[];
    pod?: unknown[];
    cooked?: unknown[];
    pickup?: unknown[];
    cookedPickup?: unknown[];
    follows?: unknown[];
    flags?: unknown[];
    omitLocation?: boolean;
  }) {
    return {
      business_locations_by_pk: overrides?.omitLocation
        ? null
        : {
            phone: '+237670000000',
            email: 'shop@example.com',
            operating_hours: null,
            pay_at_confirm: false,
            address: {
              address_line_1: 'Rue',
              city: 'Douala',
              state: 'Littoral',
              country: 'CM',
              latitude: 4,
              longitude: 9,
            },
            ...overrides?.loc,
          },
      any_item: overrides?.any ?? [{ id: 'a' }],
      pod_item: overrides?.pod ?? [],
      cooked_item: overrides?.cooked ?? [],
      pickup_item: overrides?.pickup ?? [],
      cooked_pickup_item: overrides?.cookedPickup ?? [],
      business_follows: overrides?.follows ?? [],
      application_configurations: overrides?.flags ?? [],
    };
  }

  function loadHeader(options?: {
    country?: string | null;
    where?: Record<string, unknown> | null;
    userId?: string | 'throw';
    rail?: 'stripe' | 'mobile_money';
    railThrows?: boolean;
    timezoneThrows?: boolean;
    payload?: ReturnType<typeof headerPayload>;
  }) {
    const hasura = { executeQuery: jest.fn().mockResolvedValue(options?.payload ?? headerPayload()) };
    const paymentRouting = {
      resolveOrderRail: jest.fn(async () => {
        if (options?.railThrows) throw new Error('rail down');
        return { rail: options?.rail ?? 'mobile_money' };
      }),
    };
    const deliveryConfig = {
      getTimezone: jest.fn(async () => {
        if (options?.timezoneThrows) throw new Error('zone down');
        return 'Africa/Libreville';
      }),
    };
    const service = new InventoryItemsService(
      hasura as any,
      {
        getUserId: jest.fn(() => {
          if (options?.userId === 'throw') throw new Error('no user');
          return options?.userId === undefined ? userId : options.userId;
        }),
      } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      undefined,
      undefined,
      paymentRouting as any,
      deliveryConfig as any
    );
    const where = options && 'where' in options ? options.where : { lane: true };
    const resultPromise = (service as any).storeHeaderDetails({
      locationId,
      businessId: '33333333-3333-4333-8333-333333333333',
      country: options && 'country' in options ? options.country : ' cm ',
      where,
    });
    return { resultPromise, hasura, paymentRouting, deliveryConfig };
  }

  function flag(key: string, value: unknown, country: string | null) {
    return { config_key: key, country_code: country, boolean_value: value };
  }

  it('asks for visible cooked, pickup, and pay-on-delivery items in the store country', async () => {
    const { resultPromise, hasura, paymentRouting, deliveryConfig } = loadHeader();
    const header = await resultPromise;
    const variables = hasura.executeQuery.mock.calls[0][1];
    const visible = { lane: true };
    const cooked = {
      _or: [
        { item: { is_cooked_food: { _eq: true } } },
        {
          item: {
            item_sub_category: {
              item_category: { name: { _eq: FOOD_CATEGORY_NAME } },
            },
          },
        },
      ],
    };
    const pickup = { item: { pay_at_pickup_enabled: { _eq: true } } };
    expect(variables.country).toBe('CM');
    expect(variables.withUser).toBe(true);
    expect(variables.userId).toBe(userId);
    expect(variables.flagKeys).toEqual([momoKey, PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY]);
    expect(variables.wAny).toEqual(visible);
    expect(variables.wPod).toEqual({
      _and: [visible, { item: { pay_on_delivery_enabled: { _eq: true } } }],
    });
    expect(variables.wCooked).toEqual({ _and: [visible, cooked] });
    expect(variables.wPickup).toEqual({ _and: [visible, pickup] });
    expect(variables.wCookedPickup).toEqual({ _and: [visible, pickup, cooked] });
    expect(paymentRouting.resolveOrderRail).toHaveBeenCalledWith({
      sellerCountry: 'CM',
      payerCountry: null,
    });
    expect(deliveryConfig.getTimezone).toHaveBeenCalledWith('CM');
    expect(header.phone).toBe('+237670000000');
    expect(header.is_open_now).toBeNull();
  });

  it('lets a country flag beat the global flag and ignores a string true', async () => {
    const hidden = await loadHeader({
      payload: headerPayload({
        flags: [
          flag(momoKey, false, 'CM'),
          flag(momoKey, true, null),
          flag(momoKey, true, 'GA'),
        ],
      }),
    }).resultPromise;
    expect(hidden.fulfillment).toEqual({ delivery: false, pickup: false, eat_in: false });

    const stringTrue = await loadHeader({
      payload: headerPayload({ flags: [flag(momoKey, 'true', 'CM')] }),
    }).resultPromise;
    expect(stringTrue.fulfillment.delivery).toBe(false);

    const enabled = await loadHeader({
      payload: headerPayload({ flags: [flag(momoKey, true, 'CM')] }),
    }).resultPromise;
    expect(enabled.fulfillment.delivery).toBe(true);
  });

  it('offers MoMo delivery via pay-after only when the location and the country flag agree', async () => {
    const on = await loadHeader({
      payload: headerPayload({
        loc: { pay_at_confirm: true },
        flags: [flag(PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY, true, 'CM')],
      }),
    }).resultPromise;
    expect(on.fulfillment.delivery).toBe(true);

    const flagOff = await loadHeader({
      payload: headerPayload({
        loc: { pay_at_confirm: true },
        flags: [
          flag(PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY, false, 'CM'),
          flag(PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY, true, null),
        ],
      }),
    }).resultPromise;
    expect(flagOff.fulfillment.delivery).toBe(false);

    const confirmOff = await loadHeader({
      payload: headerPayload({
        loc: { pay_at_confirm: 'true' },
        flags: [flag(PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY, true, 'CM')],
      }),
    }).resultPromise;
    expect(confirmOff.fulfillment.delivery).toBe(false);
  });

  it('offers Stripe delivery only when a visible item exists, and fails closed if the rail lookup throws', async () => {
    const card = await loadHeader({ rail: 'stripe' }).resultPromise;
    expect(card.fulfillment.delivery).toBe(true);

    const empty = await loadHeader({
      rail: 'stripe',
      payload: headerPayload({ any: [] }),
    }).resultPromise;
    expect(empty.fulfillment).toEqual({ delivery: false, pickup: false, eat_in: false });

    const failed = await loadHeader({ railThrows: true }).resultPromise;
    expect(failed.fulfillment.delivery).toBe(false);
    expect(failed.phone).toBe('+237670000000');
  });

  it('offers eat in only from the cooked-pickup intersection', async () => {
    const split = await loadHeader({
      payload: headerPayload({
        cooked: [{ id: 'meal' }],
        pickup: [{ id: 'retail' }],
        cookedPickup: [],
      }),
    }).resultPromise;
    expect(split.fulfillment).toEqual({ delivery: true, pickup: true, eat_in: false });
  });

  it('drops bad coordinates, blank contact fields, and a missing location row', async () => {
    const messy = await loadHeader({
      payload: headerPayload({
        loc: {
          phone: '   ',
          email: '  a@b.co  ',
          address: {
            address_line_1: '  Rue  ',
            city: '   ',
            state: null,
            country: 'CM',
            latitude: 'nope',
            longitude: 0,
          },
        },
      }),
    }).resultPromise;
    expect(messy.phone).toBeNull();
    expect(messy.email).toBe('a@b.co');
    expect(messy.address).toEqual({
      line: 'Rue',
      city: null,
      state: null,
      country: 'CM',
      latitude: null,
      longitude: 0,
    });

    const missing = await loadHeader({
      payload: headerPayload({ omitLocation: true }),
    }).resultPromise;
    expect(missing).toEqual({ following: false });
  });

  it('uses an empty catalog filter for a null where and does not follow a guest', async () => {
    const unsupported = loadHeader({ where: null, userId: 'anonymous' });
    const header = await unsupported.resultPromise;
    expect(unsupported.hasura.executeQuery.mock.calls[0][1].wAny).toEqual({
      id: { _is_null: true },
    });
    expect(unsupported.hasura.executeQuery.mock.calls[0][1].withUser).toBe(false);
    expect(header.following).toBe(false);

    const thrown = await loadHeader({
      userId: 'throw',
      payload: headerPayload({ follows: [{ id: 'f' }] }),
    }).resultPromise;
    expect(thrown.following).toBe(false);

    const blankCountry = loadHeader({ country: '  ' });
    const zoned = await blankCountry.resultPromise;
    expect(blankCountry.deliveryConfig.getTimezone).not.toHaveBeenCalled();
    expect(blankCountry.paymentRouting.resolveOrderRail).toHaveBeenCalledWith({
      sellerCountry: null,
      payerCountry: null,
    });
    expect(zoned.timezone).toBe('Africa/Douala');

    const zoneDown = await loadHeader({ timezoneThrows: true }).resultPromise;
    expect(zoneDown.timezone).toBe('Africa/Douala');
    expect(zoneDown.phone).toBe('+237670000000');
  });
});

