import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  AD_PREVIEW_CACHE_MAX,
  AD_PREVIEW_MISS_TTL_MS,
  AD_PREVIEW_TTL_MS,
  BoostAdPreviewService,
} from './boost-ad-preview.service';

const BOOST = '55555555-5555-4555-8555-555555555555';
const OWN = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const URL_ = 'https://business.facebook.com/ads/api/preview_iframe.php?d=abc&t=xyz';
const IFRAME = { url: URL_, width: 320, height: 580 };
const OK = { available: true, preview_url: URL_, width: 320, height: 580 };
const NONE = { available: false, preview_url: null, width: null, height: null };

describe('BoostAdPreviewService', () => {
  const hasura = { executeQuery: jest.fn() };
  const meta = { getAdPreviewIframe: jest.fn() };
  let service: BoostAdPreviewService;

  const row = (over: Record<string, unknown> = {}) => ({
    business_boosts_by_pk: { id: BOOST, business_id: OWN, meta_ad_ids: ['120200000000001'], ...over },
  });

  beforeEach(() => {
    jest.clearAllMocks();
    service = new BoostAdPreviewService(meta as never, hasura as never);
    hasura.executeQuery.mockResolvedValue(row());
    meta.getAdPreviewIframe.mockResolvedValue(IFRAME);
  });

  it('returns the signed Meta preview iframe for the owner when the boost has an ad', async () => {
    const out = await service.getForBusiness(OWN, BOOST);
    expect(out).toEqual(OK);
    expect(meta.getAdPreviewIframe).toHaveBeenCalledWith('120200000000001', 'MOBILE_FEED_STANDARD');
    expect(JSON.stringify(out)).not.toContain('120200000000001');
  });

  it('returns null width/height when Meta does not give a size', async () => {
    meta.getAdPreviewIframe.mockResolvedValue({ url: URL_, width: null, height: null });
    expect(await service.getForBusiness(OWN, BOOST)).toEqual({ available: true, preview_url: URL_, width: null, height: null });
  });

  it('uses a 20-minute positive cache TTL and serves the second call from it', async () => {
    expect(AD_PREVIEW_TTL_MS).toBe(20 * 60 * 1000);
    const t0 = Date.now();
    await service.getForBusiness(OWN, BOOST, t0);
    const second = await service.getForBusiness(OWN, BOOST, t0 + 19 * 60 * 1000);
    expect(second).toEqual(OK);
    expect(meta.getAdPreviewIframe).toHaveBeenCalledTimes(1);
    await service.getForBusiness(OWN, BOOST, t0 + 20 * 60 * 1000 + 1000);
    expect(meta.getAdPreviewIframe).toHaveBeenCalledTimes(2);
  });

  it('shares one Meta call between concurrent requests', async () => {
    await Promise.all([service.getForBusiness(OWN, BOOST), service.getForBusiness(OWN, BOOST)]);
    expect(meta.getAdPreviewIframe).toHaveBeenCalledTimes(1);
  });

  it.each([null, [], ['']])('returns unavailable without calling Meta when meta_ad_ids is %p', async (ids) => {
    hasura.executeQuery.mockResolvedValue(row({ meta_ad_ids: ids }));
    expect(await service.getForBusiness(OWN, BOOST)).toEqual(NONE);
    expect(meta.getAdPreviewIframe).not.toHaveBeenCalled();
  });

  it('returns unavailable (not an error) when Meta fails, caches the miss 5 minutes, then retries', async () => {
    expect(AD_PREVIEW_MISS_TTL_MS).toBe(5 * 60 * 1000);
    meta.getAdPreviewIframe.mockRejectedValueOnce(new Error('Meta down'));
    const t0 = Date.now();
    expect(await service.getForBusiness(OWN, BOOST, t0)).toEqual(NONE);
    expect(await service.getForBusiness(OWN, BOOST, t0 + 4 * 60 * 1000)).toEqual(NONE);
    expect(meta.getAdPreviewIframe).toHaveBeenCalledTimes(1);
    expect(await service.getForBusiness(OWN, BOOST, t0 + AD_PREVIEW_MISS_TTL_MS + 1000)).toEqual(OK);
  });

  it('returns unavailable when Meta has no valid preview iframe', async () => {
    meta.getAdPreviewIframe.mockResolvedValue(null);
    expect(await service.getForBusiness(OWN, BOOST)).toEqual(NONE);
  });

  it('rejects a boost of another business', async () => {
    await expect(service.getForBusiness(OTHER, BOOST)).rejects.toBeInstanceOf(ForbiddenException);
    expect(meta.getAdPreviewIframe).not.toHaveBeenCalled();
  });

  it('404s an unknown or invalid boost id', async () => {
    hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: null });
    await expect(service.getForBusiness(OWN, BOOST)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getForBusiness(OWN, 'nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('caps the cache size', async () => {
    for (let i = 0; i < AD_PREVIEW_CACHE_MAX + 5; i++) {
      const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
      hasura.executeQuery.mockResolvedValue({ business_boosts_by_pk: { id, business_id: OWN, meta_ad_ids: [String(1000 + i)] } });
      await service.getForBusiness(OWN, id);
    }
    expect(service.cacheSize()).toBe(AD_PREVIEW_CACHE_MAX);
  });
});
