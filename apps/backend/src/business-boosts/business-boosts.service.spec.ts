import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { pickFeePercent } from './business-boosts-settings.service';
import { BusinessBoostsService, normalizeLanguages, normalizeWebsite } from './business-boosts.service';

const LOC = '11111111-1111-4111-8111-111111111111';
const BIZ = '22222222-2222-4222-8222-222222222222';

describe('BusinessBoostsService', () => {
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn() };
  const settings = { listActivePackages: jest.fn(), getActivePackage: jest.fn(), getFeePercent: jest.fn() };
  const routing = { getBusinessCountryCode: jest.fn() };
  let service: BusinessBoostsService;

  const pkg = { id: 'boost_3d', name_en: 'S', name_fr: 'S', xaf_price: 10000, cad_price: 23, cad_ad_spend: 23, duration_days: 3 };

  beforeEach(() => {
    jest.resetAllMocks();
    service = new BusinessBoostsService(hasura as never, settings as never, routing as never);
    routing.getBusinessCountryCode.mockResolvedValue('CM');
    settings.getActivePackage.mockResolvedValue(pkg);
    settings.listActivePackages.mockResolvedValue([pkg]);
    settings.getFeePercent.mockResolvedValue(20);
    hasura.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('country_currencies') || q.includes('currency')) return { countries: [{ currency_code: 'XAF' }] };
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
