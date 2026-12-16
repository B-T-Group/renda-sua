import { BadRequestException } from '@nestjs/common';
import { StubMetaMarketingClient } from '../meta-marketing/stub-meta-marketing.client';
import { BoostMetaService } from './boost-meta.service';

jest.mock('axios', () => ({ __esModule: true, default: { get: jest.fn().mockResolvedValue({ data: new Uint8Array([1, 2, 3]).buffer }) } }));

function boostRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'b1', status: 'in_review', business_id: 'biz1', business_location_id: 'loc1', meta_spend_cad: '23.00',
    duration_days: 3, target_radius_km: 10, approved_at: '2026-12-16T00:00:00Z',
    meta_campaign_id: null, meta_adset_id: null, meta_ad_ids: null,
    business: { name: 'Chez X' },
    business_location: { id: 'loc1', name: 'Akwa', is_restaurant: false, address: { city: 'Douala', country: 'CM', latitude: 4.05, longitude: 9.7 } },
    creatives: [
      { id: 'cr1', format: 'image', language: 'fr', headline: 'Chez X sur Rendasua', primary_text: 'Commandez', description: null, call_to_action: 'ORDER_NOW', media: [{ image_url: 'https://img/1.jpg', item_name: 'Ndolé' }], meta_creative_id: null, meta_ad_id: null },
    ],
    ...overrides,
  };
}

describe('BoostMetaService', () => {
  let meta: StubMetaMarketingClient;
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn().mockResolvedValue({}) };
  const boosts = { transition: jest.fn().mockResolvedValue(true) };
  const config = { get: jest.fn((k: string) => (k === 'publicWebAppUrl' ? 'https://rendasua.com' : { instagramUserId: '' })) };
  let service: BoostMetaService;

  beforeEach(() => {
    jest.clearAllMocks();
    meta = new StubMetaMarketingClient();
    service = new BoostMetaService(meta, hasura as never, boosts as never, config as never);
  });

  it('creates PAUSED campaign, ad set, creative and ad, saves each id, then marks submitted', async () => {
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: boostRow() });
    const out = await service.submitToMeta('b1');
    expect(meta.calls.map((c) => c.method)).toEqual(['createCampaign', 'createAdSet', 'uploadImage', 'createCreative', 'createAd']);
    // 23 CAD is under Meta's campaign spend-cap minimum: the ad set lifetime budget is the cap.
    expect(meta.calls[0].input).not.toHaveProperty('spendCapMinor');
    expect((meta.calls[1].input as any).lifetimeBudgetMinor).toBe(2300);
    expect((meta.calls[1].input as any).targeting.geo_locations.custom_locations[0]).toMatchObject({ latitude: 4.05, radius: 10 });
    expect((meta.calls[3].input as any).link).toContain('utm_campaign=boost_b1');
    expect([...meta.statuses.values()].every((s) => s === 'PAUSED')).toBe(true);
    const saved = hasura.executeMutation.mock.calls.map((c) => c[1].set);
    expect(saved).toEqual(expect.arrayContaining([
      { meta_campaign_id: out.campaignId },
      expect.objectContaining({ meta_adset_id: out.adSetId }),
      { meta_creative_id: expect.any(String) },
      { meta_ad_id: out.adIds[0] },
    ]));
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'submitted', expect.objectContaining({ meta_ad_ids: out.adIds }), 'in_review');
  });

  it('resumes after a partial failure without duplicating Meta objects', async () => {
    hasura.executeQuery.mockResolvedValue({
      business_boosts_by_pk: boostRow({
        meta_campaign_id: 'c_old', meta_adset_id: 's_old',
        creatives: [{ ...boostRow().creatives[0], meta_creative_id: 'cr_old', meta_ad_id: null }],
      }),
    });
    const out = await service.submitToMeta('b1');
    expect(meta.calls.map((c) => c.method)).toEqual(['createAd']);
    expect(out.campaignId).toBe('c_old');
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
