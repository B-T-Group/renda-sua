import { BadRequestException } from '@nestjs/common';
import { MetaApiError } from '../meta-marketing/meta-marketing.types';
import { StubMetaMarketingClient } from '../meta-marketing/stub-meta-marketing.client';
import { BoostMetaService } from './boost-meta.service';

const META_CONFIG = {
  instagramUserId: '',
  catalogId: 'cat1',
  appId: 'app1',
  appStoreUrls: ['http://play.google.com/store/apps/details?id=com.rendasua.agent', 'http://itunes.apple.com/app/id6760085423'],
};

function boostRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'b1', status: 'in_review', business_id: 'biz1', business_location_id: 'loc1', meta_spend_cad: '23.00',
    duration_days: 3, target_radius_km: 10, approved_at: '2026-12-16T00:00:00Z',
    meta_product_set_id: null, meta_campaign_id: null, meta_adset_id: null, meta_creative_id: null, meta_ad_ids: null,
    targeting: null,
    business: { name: 'Chez X' },
    business_location: { id: 'loc1', name: 'Akwa', is_restaurant: true, address: { city: 'Douala', country: 'CM', latitude: 4.05, longitude: 9.7 } },
    ...overrides,
  };
}

describe('BoostMetaService (catalog ads)', () => {
  let meta: StubMetaMarketingClient;
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn().mockResolvedValue({}) };
  const boosts = { transition: jest.fn().mockResolvedValue(true) };
  const catalog = { alcoholRetailerIds: jest.fn().mockResolvedValue(['inv-beer']) };
  const config = { get: jest.fn((k: string) => (k === 'publicWebAppUrl' ? 'https://rendasua.com' : META_CONFIG)) };
  let service: BoostMetaService;

  beforeEach(() => {
    jest.clearAllMocks();
    config.get.mockImplementation((k: string) => (k === 'publicWebAppUrl' ? 'https://rendasua.com' : META_CONFIG));
    meta = new StubMetaMarketingClient();
    service = new BoostMetaService(meta, hasura as never, boosts as never, catalog as never, config as never);
  });

  const input = (method: string) => meta.calls.find((c) => c.method === method)?.input as any;

  it('builds product set → campaign → ad set → catalog creative → ad, all PAUSED, and marks submitted', async () => {
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: boostRow() });
    const out = await service.submitToMeta('b1');
    expect(meta.calls.map((c) => c.method)).toEqual([
      'findCatalogProducts', 'createProductSet', 'createCampaign', 'createAdSet', 'createCatalogCreative', 'createAd',
    ]);
    const filter = { and: [{ custom_label_0: { eq: 'biz1' } }, { retailer_id: { is_not_any: ['inv-beer'] } }] };
    expect(input('findCatalogProducts')).toEqual({ catalogId: 'cat1', filter, limit: 5 });
    expect(input('createProductSet')).toEqual({ catalogId: 'cat1', filter, name: expect.stringContaining('boost:b1') });
    // 23 CAD is under Meta's campaign spend-cap minimum: the ad set lifetime budget is the cap.
    expect(input('createCampaign')).toEqual({ name: expect.stringContaining('vendor_id:biz1'), productCatalogId: 'cat1' });
    const adSet = input('createAdSet');
    expect(adSet.lifetimeBudgetMinor).toBe(2300);
    expect(new Date(adSet.endTime).getTime() - new Date(adSet.startTime).getTime()).toBe(3 * 24 * 3600 * 1000);
    expect(adSet.targeting.geo_locations).toEqual({
      custom_locations: [{ latitude: 4.05, longitude: 9.7, radius: 10, distance_unit: 'kilometer' }],
      location_types: ['home', 'recent'],
    });
    expect(adSet.targeting).not.toHaveProperty('app_install_state');
    // META_CONFIG has no Instagram account: Facebook-only placements.
    expect(adSet.targeting.publisher_platforms).toEqual(['facebook']);
    expect(adSet.promotedObject).toEqual({
      product_set_id: out.productSetId,
      application_id: 'app1',
      custom_event_type: 'CONTENT_VIEW',
      object_store_urls: META_CONFIG.appStoreUrls,
    });
    expect(input('createCatalogCreative')).toEqual({
      name: expect.stringContaining('catalog'),
      productSetId: out.productSetId,
      link: 'https://rendasua.com/store/loc1?menu=food&utm_source=meta&utm_medium=paid&utm_campaign=boost_b1&utm_content=catalog',
      message: '{{product.name}} · Chez X',
      headline: '{{product.name}}',
      callToAction: 'ORDER_NOW',
      appId: 'app1',
      urlTags: 'utm_source=meta&utm_medium=paid&utm_campaign=boost_b1',
    });
    expect([...meta.statuses.values()].every((s) => s === 'PAUSED')).toBe(true);
    expect(meta.calls.some((c) => c.method === 'activate')).toBe(false);
    const saved = hasura.executeMutation.mock.calls.map((c) => c[1].set);
    expect(saved).toEqual([
      { meta_product_set_id: out.productSetId },
      { meta_campaign_id: out.campaignId },
      expect.objectContaining({ meta_adset_id: out.adSetId }),
      { meta_creative_id: expect.any(String) },
      { meta_ad_ids: out.adIds },
    ]);
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'submitted', expect.objectContaining({ meta_ad_ids: out.adIds }), 'in_review');
  });

  const withInstagram = () =>
    config.get.mockImplementation((k: string) =>
      k === 'publicWebAppUrl' ? 'https://rendasua.com' : { ...META_CONFIG, instagramUserId: 'ig1' }
    );

  it('keeps the default Facebook + Instagram (Advantage+) placements when an Instagram account is configured', async () => {
    withInstagram();
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: boostRow() });
    await service.submitToMeta('b1');
    expect(input('createAdSet').targeting).not.toHaveProperty('publisher_platforms');
  });

  it('on resume, switches an existing ad set to Facebook-only placements before creating the ad when no Instagram account', async () => {
    const stored = {
      geo_locations: { custom_locations: [{ latitude: 46.02, longitude: -73.44, radius: 3, distance_unit: 'kilometer' }], location_types: ['home', 'recent'] },
      age_min: 18, age_max: 65, brand_safety_content_filter_levels: ['FACEBOOK_RELAXED', 'AN_RELAXED'], targeting_automation: { advantage_audience: 1 },
    };
    hasura.executeQuery.mockResolvedValue({
      business_boosts_by_pk: boostRow({ meta_product_set_id: 'ps', meta_campaign_id: 'c', meta_adset_id: 's_old', meta_creative_id: 'cr', targeting: stored }),
    });
    await service.submitToMeta('b1');
    expect(meta.calls.map((c) => c.method)).toEqual(['updateAdSetTargeting', 'createAd']);
    expect(input('updateAdSetTargeting')).toEqual({ adSetId: 's_old', targeting: { ...stored, publisher_platforms: ['facebook'] } });
    expect(hasura.executeMutation.mock.calls[0][1].set).toEqual({ targeting: { ...stored, publisher_platforms: ['facebook'] } });
  });

  it('on resume, rebuilds the area from the store address when no targeting was stored', async () => {
    hasura.executeQuery.mockResolvedValue({
      business_boosts_by_pk: boostRow({ meta_product_set_id: 'ps', meta_campaign_id: 'c', meta_adset_id: 's_old', meta_creative_id: 'cr' }),
    });
    await service.submitToMeta('b1');
    expect(input('updateAdSetTargeting')).toEqual({
      adSetId: 's_old',
      targeting: expect.objectContaining({
        geo_locations: expect.objectContaining({ custom_locations: [expect.objectContaining({ latitude: 4.05, longitude: 9.7 })] }),
        publisher_platforms: ['facebook'],
      }),
    });
  });

  it('on resume, leaves an ad set that is already Facebook-only alone, and never edits placements when Instagram is configured', async () => {
    const fb = { geo_locations: { regions: [{ key: '1' }], location_types: ['home', 'recent'] }, age_min: 18, age_max: 65, brand_safety_content_filter_levels: [], targeting_automation: { advantage_audience: 1 }, publisher_platforms: ['facebook'] };
    hasura.executeQuery.mockResolvedValue({
      business_boosts_by_pk: boostRow({ meta_product_set_id: 'ps', meta_campaign_id: 'c', meta_adset_id: 's', meta_creative_id: 'cr', targeting: fb }),
    });
    await service.submitToMeta('b1');
    expect(meta.calls.map((c) => c.method)).toEqual(['createAd']);

    meta = new StubMetaMarketingClient();
    service = new BoostMetaService(meta, hasura as never, boosts as never, catalog as never, config as never);
    withInstagram();
    hasura.executeQuery.mockResolvedValue({
      business_boosts_by_pk: boostRow({ meta_product_set_id: 'ps', meta_campaign_id: 'c', meta_adset_id: 's', meta_creative_id: 'cr', targeting: { ...fb, publisher_platforms: undefined } }),
    });
    await service.submitToMeta('b1');
    expect(meta.calls.map((c) => c.method)).toEqual(['createAd']);
  });

  it('maps Meta ad creation invalid-parameter errors (e.g. Instagram account missing) to 400', async () => {
    jest.spyOn(meta, 'createAd').mockRejectedValueOnce(
      new MetaApiError('Invalid parameter: Instagram Account Is Missing — Select an Instagram account or a Facebook Page to represent your business on Instagram.', 100, 1772103, false, false, 400)
    );
    hasura.executeQuery.mockResolvedValue({
      business_boosts_by_pk: boostRow({ meta_product_set_id: 'ps', meta_campaign_id: 'c', meta_adset_id: 's', meta_creative_id: 'cr' }),
    });
    const err = await service.submitToMeta('b1').catch((e) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(err.message).toMatch(/Meta refused the ad: Invalid parameter: Instagram Account Is Missing/);
    expect(boosts.transition).not.toHaveBeenCalled();
  });

  it('maps Meta creative creation invalid-parameter errors to 400, and leaves other Meta errors alone', async () => {
    hasura.executeQuery.mockResolvedValue({
      business_boosts_by_pk: boostRow({ meta_product_set_id: 'ps', meta_campaign_id: 'c', meta_adset_id: 's', targeting: { geo_locations: {}, publisher_platforms: ['facebook'] } }),
    });
    jest.spyOn(meta, 'createCatalogCreative').mockRejectedValueOnce(new MetaApiError('Invalid parameter', 100, undefined, false, false, 400));
    await expect(service.submitToMeta('b1')).rejects.toBeInstanceOf(BadRequestException);
    const serverErr = new MetaApiError('Service unavailable', 2, undefined, true, false, 503);
    jest.spyOn(meta, 'createCatalogCreative').mockRejectedValueOnce(serverErr);
    await expect(service.submitToMeta('b1')).rejects.toBe(serverErr);
    expect(boosts.transition).not.toHaveBeenCalled();
  });

  it('sets a campaign spend cap from 140 CAD', async () => {
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: boostRow({ meta_spend_cad: '140.00' }) });
    await service.submitToMeta('b1');
    expect(input('createCampaign').spendCapMinor).toBe(14000);
    expect(input('createAdSet').lifetimeBudgetMinor).toBe(14000);
  });

  it('does not send a campaign spend cap one cent under the Meta minimum', async () => {
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: boostRow({ meta_spend_cad: '139.99' }) });
    await service.submitToMeta('b1');
    expect(input('createCampaign')).toEqual({ name: expect.stringContaining('vendor_id:biz1'), productCatalogId: 'cat1' });
    expect(input('createCampaign').spendCapMinor).toBeUndefined();
    expect(input('createAdSet').lifetimeBudgetMinor).toBe(13999);
  });

  it('refuses 1001 alcohol exclusions before creating anything, and still sends 1000', async () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `alc-${i}`);
    catalog.alcoholRetailerIds.mockResolvedValueOnce(ids(1001));
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: boostRow() });
    await expect(service.submitToMeta('b1')).rejects.toThrow(/1001 alcohol items/);
    expect(meta.calls).toHaveLength(0);
    expect(hasura.executeMutation).not.toHaveBeenCalled();

    catalog.alcoholRetailerIds.mockResolvedValueOnce(ids(1000));
    await service.submitToMeta('b1');
    expect(input('createProductSet').filter.and[1].retailer_id.is_not_any).toHaveLength(1000);
    expect(meta.calls.some((c) => c.method === 'createCampaign')).toBe(true);
  });

  it('only filters on the business when it has no alcohol', async () => {
    catalog.alcoholRetailerIds.mockResolvedValueOnce([]);
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: boostRow() });
    await service.submitToMeta('b1');
    expect(input('createProductSet').filter).toEqual({ custom_label_0: { eq: 'biz1' } });
  });

  it('refuses cleanly, before creating anything on Meta, when the business has no catalog products', async () => {
    meta.catalogProducts = [];
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: boostRow() });
    await expect(service.submitToMeta('b1')).rejects.toThrow(/No products of this business in the Meta catalog cat1/);
    expect(meta.calls.map((c) => c.method)).toEqual(['findCatalogProducts']);
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(boosts.transition).not.toHaveBeenCalled();
  });

  it('maps Meta ad set invalid-parameter errors to 400 after the campaign is saved', async () => {
    jest.spyOn(meta, 'createAdSet').mockRejectedValueOnce(
      new MetaApiError('Invalid parameter: Your promoted object must include a product set ID.', 100, undefined, false, false, 400)
    );
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: boostRow() });
    await expect(service.submitToMeta('b1')).rejects.toEqual(
      expect.objectContaining({
        message: expect.stringMatching(/Meta refused the ad set: Invalid parameter/),
      })
    );
    expect(hasura.executeMutation.mock.calls.map((c) => c[1].set)).toEqual([
      { meta_product_set_id: expect.any(String) },
      { meta_campaign_id: expect.any(String) },
    ]);
    expect(boosts.transition).not.toHaveBeenCalled();
  });

  it('resumes after a partial failure without duplicating Meta objects', async () => {
    hasura.executeQuery.mockResolvedValue({
      business_boosts_by_pk: boostRow({ meta_product_set_id: 'ps_old', meta_campaign_id: 'c_old', meta_adset_id: 's_old', meta_creative_id: 'cr_old' }),
    });
    const out = await service.submitToMeta('b1');
    // No Instagram account configured: the resumed ad set is moved to Facebook-only placements first.
    expect(meta.calls.map((c) => c.method)).toEqual(['updateAdSetTargeting', 'createAd']);
    expect(input('createAd')).toEqual({ name: expect.any(String), adSetId: 's_old', creativeId: 'cr_old' });
    expect(out).toMatchObject({ productSetId: 'ps_old', campaignId: 'c_old', adSetId: 's_old' });
    expect(catalog.alcoholRetailerIds).not.toHaveBeenCalled();
  });

  it('does not create a second ad when only the transition failed', async () => {
    hasura.executeQuery.mockResolvedValue({
      business_boosts_by_pk: boostRow({ meta_product_set_id: 'ps', meta_campaign_id: 'c', meta_adset_id: 's', meta_creative_id: 'cr', meta_ad_ids: ['a_old'] }),
    });
    const out = await service.submitToMeta('b1');
    expect(meta.calls).toHaveLength(0);
    expect(out.adIds).toEqual(['a_old']);
  });

  it('only sends ops-approved boosts in review', async () => {
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: boostRow({ status: 'paid' }) });
    await expect(service.submitToMeta('b1')).rejects.toBeInstanceOf(BadRequestException);
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: boostRow({ approved_at: null }) });
    await expect(service.submitToMeta('b1')).rejects.toBeInstanceOf(BadRequestException);
    expect(meta.calls).toHaveLength(0);
  });

  it('falls back to the city, then refuses rather than going country-wide', async () => {
    const geo = await service.resolveGeo({ city: 'Douala', country: 'CM' }, 10);
    expect(geo.cities?.[0]).toMatchObject({ key: 'stub_city_douala', radius: 17 });
    await expect(service.resolveGeo({ country: 'CM' }, 10)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('marks a boost rejected when Meta disapproves every ad', async () => {
    jest.spyOn(meta, 'getAdStatuses').mockResolvedValue([
      { id: 'a1', effective_status: 'DISAPPROVED', ad_review_feedback: { global: { POLICY: 'Misleading claim' } } },
    ]);
    hasura.executeQuery.mockResolvedValue({ business_boosts: [{ id: 'b1', status: 'in_meta_review', meta_ad_ids: ['a1'] }] });
    await expect(service.syncReviewStatuses()).resolves.toEqual({ checked: 1, changed: 1 });
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'rejected', expect.objectContaining({ rejection_reason: 'Misleading claim' }));
  });

  it('skips the review cron with the stub client', async () => {
    await service.syncReviewStatusesCron();
    expect(hasura.executeQuery).not.toHaveBeenCalled();
  });
});
