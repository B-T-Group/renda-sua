import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { pickFeePercent } from './business-boosts-settings.service';
import {
  BOOST_BUSINESS_NO_ACTIVE_ITEMS,
  BOOST_LOCATION_NO_ACTIVE_ITEMS,
} from './boost-location-inventory.util';
import { BusinessBoostsService, normalizeLanguages, normalizeWebsite } from './business-boosts.service';

const LOC = '11111111-1111-4111-8111-111111111111';
const BIZ = '22222222-2222-4222-8222-222222222222';
const LOC2 = '33333333-3333-4333-8333-333333333333';

describe('BusinessBoostsService', () => {
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn() };
  const settings = { listActivePackages: jest.fn(), getActivePackage: jest.fn(), getFeePercent: jest.fn() };
  const routing = { getBusinessCountryCode: jest.fn(), countrySupportsBoostPayments: jest.fn() };
  let service: BusinessBoostsService;

  const pkg = { id: 'boost_3d', name_en: 'S', name_fr: 'S', xaf_price: 10000, cad_price: 23, cad_ad_spend: 23, duration_days: 3 };

  beforeEach(() => {
    jest.resetAllMocks();
    service = new BusinessBoostsService(hasura as never, settings as never, routing as never);
    routing.getBusinessCountryCode.mockResolvedValue('CM');
    routing.countrySupportsBoostPayments.mockReturnValue(true);
    settings.getActivePackage.mockResolvedValue(pkg);
    settings.listActivePackages.mockResolvedValue([pkg]);
    settings.getFeePercent.mockResolvedValue(20);
    hasura.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('query BoostEligibility')) {
        return {
          businesses_by_pk: { id: BIZ, user: { country: 'CM' }, business_locations: [] },
          items_aggregate: { aggregate: { count: 5 } },
          supported_payment_systems: [{ name: 'freemopay', country: 'CM' }],
        };
      }
      if (q.includes('country_currencies') || q.includes('currency')) return { countries: [{ currency_code: 'XAF' }] };
      if (q.includes('BoostBusinessLocationsWithInventory')) {
        return {
          business_locations: [
            { id: LOC, business_id: BIZ, name: 'Chez X', is_active: true, is_primary: true, address: { city: 'Douala', latitude: 4.05, longitude: 9.7 }, active_inventory: { aggregate: { count: 3 } } },
          ],
        };
      }
      if (q.includes('BoostLocation')) {
        return { business_locations_by_pk: { id: LOC, business_id: BIZ, name: 'Chez X', is_active: true, address: { city: 'Douala', latitude: 4.05, longitude: 9.7 } } };
      }
      return {};
    });
    hasura.executeMutation.mockImplementation(async (_q: string, vars: any) => ({ insert_business_boosts_one: vars.object }));
  });

  it('creates a draft with budget and fee stored separately', async () => {
    jest.spyOn(service, 'resolveBusinessCurrency').mockResolvedValue({ currency: 'XAF', country: 'CM' });
    const row: any = await service.createDraft({ businessId: BIZ, userId: 'u1', dto: { businessLocationId: LOC, packageId: 'boost_3d' } });
    expect(row).toMatchObject({
      status: 'draft', currency: 'XAF', ad_budget_amount: 10000, fee_amount: 2000, total_amount: 12000,
      fee_percent: 20, meta_spend_cad: 23, duration_days: 3, languages: ['fr', 'en'],
      target_mode: 'area', target_city: null, target_country: null, target_radius_km: 10,
    });
  });

  it('creates a whole-city draft validated against the merchant country with null radius', async () => {
    jest.spyOn(service, 'resolveBusinessCurrency').mockResolvedValue({ currency: 'XAF', country: 'CM' });
    const row: any = await service.createDraft({
      businessId: BIZ,
      userId: 'u1',
      dto: { businessLocationId: LOC, packageId: 'boost_3d', targetMode: 'city', targetCity: 'Yaounde', targetRadiusKm: 25 },
    });
    expect(row).toMatchObject({
      target_mode: 'city',
      target_city: 'Yaoundé',
      target_country: 'CM',
      target_radius_km: null,
    });
  });

  it('rejects whole-city draft when city is missing or outside the merchant country', async () => {
    jest.spyOn(service, 'resolveBusinessCurrency').mockResolvedValue({ currency: 'XAF', country: 'CM' });
    await expect(
      service.createDraft({ businessId: BIZ, userId: 'u1', dto: { businessLocationId: LOC, packageId: 'boost_3d', targetMode: 'city' } })
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createDraft({ businessId: BIZ, userId: 'u1', dto: { businessLocationId: LOC, packageId: 'boost_3d', targetMode: 'city', targetCity: 'Toronto' } })
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a location of another business', async () => {
    jest.spyOn(service, 'resolveBusinessCurrency').mockResolvedValue({ currency: 'XAF', country: 'CM' });
    await expect(
      service.createDraft({ businessId: 'other', userId: 'u1', dto: { businessLocationId: LOC, packageId: 'boost_3d' } })
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses an unknown package', async () => {
    jest.spyOn(service, 'resolveBusinessCurrency').mockResolvedValue({ currency: 'XAF', country: 'CM' });
    settings.getActivePackage.mockResolvedValue(null);
    await expect(
      service.createDraft({ businessId: BIZ, userId: 'u1', dto: { businessLocationId: LOC, packageId: 'nope_x' } })
    ).rejects.toBeInstanceOf(BadRequestException);
  });


  describe('boost location must have active items', () => {
    const addr = { city: 'Joliette', latitude: 46.02, longitude: -73.45 };
    const loc = (id: string, name: string, primary: boolean, count: number) => ({
      id, business_id: BIZ, name, is_active: true, is_primary: primary, address: addr,
      active_inventory: { aggregate: { count } },
    });
    function withLocations(locations: unknown[], byPk: Record<string, unknown> | null = null) {
      jest.spyOn(service, 'resolveBusinessCurrency').mockResolvedValue({ currency: 'CAD', country: 'CA' });
      hasura.executeQuery.mockImplementation(async (q: string) => {
        if (q.includes('query BoostEligibility')) {
          return {
            businesses_by_pk: { id: BIZ, user: { country: 'CA' }, business_locations: [] },
            items_aggregate: { aggregate: { count: 5 } },
            supported_payment_systems: [{ name: 'stripe', country: 'CA' }],
          };
        }
        if (q.includes('BoostBusinessLocationsWithInventory')) return { business_locations: locations };
        if (q.includes('BoostLocation')) return { business_locations_by_pk: byPk };
        return {};
      });
    }
    const insertedLocation = () =>
      (hasura.executeMutation.mock.calls.find((c) => String(c[0]).includes('InsertBusinessBoost'))?.[1] as any)?.object
        ?.business_location_id;

    it('rejects an explicitly requested location with 0 active inventory rows (400)', async () => {
      // Blasong - Joliette (primary, empty) while CoachBlaise - Joliette holds the books.
      withLocations([loc(LOC, 'Blasong - Joliette', true, 0), loc(LOC2, 'CoachBlaise - Joliette', false, 3)]);
      await expect(
        service.createDraft({ businessId: BIZ, userId: 'u1', dto: { businessLocationId: LOC, packageId: 'boost_3d' } })
      ).rejects.toMatchObject({ message: BOOST_LOCATION_NO_ACTIVE_ITEMS });
      await expect(
        service.createDraft({ businessId: BIZ, userId: 'u1', dto: { businessLocationId: LOC, packageId: 'boost_3d' } })
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('rejects with 400 when no location of the business has active items', async () => {
      withLocations([loc(LOC, 'Empty', true, 0)]);
      await expect(
        service.createDraft({ businessId: BIZ, userId: 'u1', dto: { businessLocationId: LOC, packageId: 'boost_3d' } })
      ).rejects.toMatchObject({ message: BOOST_LOCATION_NO_ACTIVE_ITEMS });
      await expect(
        service.createDraft({ businessId: BIZ, userId: 'u1', dto: { packageId: 'boost_3d' } })
      ).rejects.toMatchObject({ message: BOOST_BUSINESS_NO_ACTIVE_ITEMS });
    });

    it('defaults to the other location with active items when the primary is empty and none is passed', async () => {
      withLocations([loc(LOC, 'Blasong - Joliette', true, 0), loc(LOC2, 'CoachBlaise - Joliette', false, 3)]);
      const row: any = await service.createDraft({ businessId: BIZ, userId: 'u1', dto: { packageId: 'boost_3d' } });
      expect(row.business_location_id).toBe(LOC2);
      expect(insertedLocation()).toBe(LOC2);
    });

    it('defaults to the primary location when it has active items', async () => {
      withLocations([loc(LOC, 'Main', true, 2), loc(LOC2, 'Second', false, 5)]);
      const row: any = await service.createDraft({ businessId: BIZ, userId: 'u1', dto: { packageId: 'boost_3d' } });
      expect(row.business_location_id).toBe(LOC);
    });

    it('accepts an explicitly requested non-primary location that has active items', async () => {
      withLocations([loc(LOC, 'Blasong - Joliette', true, 0), loc(LOC2, 'CoachBlaise - Joliette', false, 3)]);
      const row: any = await service.createDraft({ businessId: BIZ, userId: 'u1', dto: { businessLocationId: LOC2, packageId: 'boost_3d' } });
      expect(row.business_location_id).toBe(LOC2);
    });

    it('keeps 404 for another business location and 400 for an inactive own location', async () => {
      withLocations([loc(LOC, 'Main', true, 2)], { id: LOC2, business_id: 'other', is_active: true });
      await expect(
        service.createDraft({ businessId: BIZ, userId: 'u1', dto: { businessLocationId: LOC2, packageId: 'boost_3d' } })
      ).rejects.toBeInstanceOf(NotFoundException);
      withLocations([loc(LOC, 'Main', true, 2)], { id: LOC2, business_id: BIZ, is_active: false });
      await expect(
        service.createDraft({ businessId: BIZ, userId: 'u1', dto: { businessLocationId: LOC2, packageId: 'boost_3d' } })
      ).rejects.toMatchObject({ message: 'This location is not active' });
    });

    it('counts only storefront-visible inventory as active', async () => {
      withLocations([loc(LOC, 'Main', true, 2)]);
      await service.createDraft({ businessId: BIZ, userId: 'u1', dto: { businessLocationId: LOC, packageId: 'boost_3d' } });
      const call = hasura.executeQuery.mock.calls.find((c) => String(c[0]).includes('BoostBusinessLocationsWithInventory'));
      expect((call?.[1] as any).activeWhere).toMatchObject({
        is_active: { _eq: true },
        item: { is_active: { _eq: true }, moderation_status: { _eq: 'approved' } },
      });
    });
  });

  it('lists packages without fee % or Meta spend', async () => {
    jest.spyOn(service, 'resolveBusinessCurrency').mockResolvedValue({ currency: 'XAF', country: 'CM' });
    const list = await service.listPackagesForBusiness(BIZ);
    expect(list[0]).toEqual({ package_id: 'boost_3d', name_en: 'S', name_fr: 'S', duration_days: 3, currency: 'XAF', ad_budget_amount: 10000, fee_amount: 2000, total_amount: 12000, fee_tax_included: true });
  });

  it('only returns the business own boost', async () => {
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: { id: LOC, business_id: 'someone-else' } });
    await expect(service.getForBusiness(BIZ, LOC)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('transitions atomically from the allowed statuses only', async () => {
    hasura.executeMutation.mockResolvedValue({ update_business_boosts: { returning: [{ id: LOC, status: 'submitted' }] } });
    await expect(service.transition(LOC, 'submitted', { meta_campaign_id: 'c1' })).resolves.toBe(true);
    const vars = hasura.executeMutation.mock.calls[0][1];
    expect(vars.from).toEqual(['in_review']);
    expect(vars.set).toMatchObject({ status: 'submitted', meta_campaign_id: 'c1' });
    expect(vars.set.submitted_at).toEqual(expect.any(String));
  });

  it('reports false when another worker already moved the boost', async () => {
    hasura.executeMutation.mockResolvedValue({ update_business_boosts: { returning: [] } });
    await expect(service.transition(LOC, 'paid')).resolves.toBe(false);
  });
});

describe('boost helpers', () => {
  it('picks the country fee row, then global, then 20', () => {
    expect(pickFeePercent([{ country_code: null, number_value: '15' }, { country_code: 'CA', number_value: 25 }], 'CA')).toBe(25);
    expect(pickFeePercent([{ country_code: null, number_value: '15' }], 'CM')).toBe(15);
    expect(pickFeePercent([], 'CM')).toBe(20);
    expect(pickFeePercent([{ country_code: null, number_value: 500 }], 'CM')).toBe(20);
  });

  it('defaults languages by currency', () => {
    expect(normalizeLanguages(undefined, 'XAF')).toEqual(['fr', 'en']);
    expect(normalizeLanguages(undefined, 'CAD')).toEqual(['en', 'fr']);
    expect(normalizeLanguages(['EN', 'de'], 'XAF')).toEqual(['en']);
  });

  it('normalizes websites and refuses non-http schemes', () => {
    expect(normalizeWebsite('chezx.cm')).toBe('https://chezx.cm/');
    expect(normalizeWebsite('  ')).toBeNull();
    expect(() => normalizeWebsite('javascript:alert(1)')).toThrow(BadRequestException);
  });
});
