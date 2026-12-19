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
const LINK = 'https://fb.me/2abcDEF';

describe('BoostAdPreviewService', () => {
  const hasura = { executeQuery: jest.fn() };
  const meta = { getAdPreviewShareableLink: jest.fn() };
  let service: BoostAdPreviewService;

  const row = (over: Record<string, unknown> = {}) => ({
    business_boosts_by_pk: { id: BOOST, business_id: OWN, meta_ad_ids: ['120200000000001'], ...over },
  });

  beforeEach(() => {
    jest.clearAllMocks();
    service = new BoostAdPreviewService(meta as never, hasura as never);
    hasura.executeQuery.mockResolvedValue(row());
    meta.getAdPreviewShareableLink.mockResolvedValue(LINK);
  });

  it('returns the Meta preview link for the owner when the boost has an ad', async () => {
    const out = await service.getForBusiness(OWN, BOOST);
    expect(out).toEqual({ available: true, preview_url: LINK });
    expect(meta.getAdPreviewShareableLink).toHaveBeenCalledWith('120200000000001');
    expect(JSON.stringify(out)).not.toContain('120200000000001');
  });

  it('serves the second call from the 24h cache without calling Meta again', async () => {
    const t0 = Date.now();
    await service.getForBusiness(OWN, BOOST, t0);
    const second = await service.getForBusiness(OWN, BOOST, t0 + AD_PREVIEW_TTL_MS - 1000);
    expect(second).toEqual({ available: true, preview_url: LINK });
    expect(meta.getAdPreviewShareableLink).toHaveBeenCalledTimes(1);
    await service.getForBusiness(OWN, BOOST, t0 + AD_PREVIEW_TTL_MS + 1000);
    expect(meta.getAdPreviewShareableLink).toHaveBeenCalledTimes(2);
  });

  it('shares one Meta call between concurrent requests', async () => {
    await Promise.all([service.getForBusiness(OWN, BOOST), service.getForBusiness(OWN, BOOST)]);
    expect(meta.getAdPreviewShareableLink).toHaveBeenCalledTimes(1);
  });

  it.each([null, [], ['']])('returns unavailable without calling Meta when meta_ad_ids is %p', async (ids) => {
    hasura.executeQuery.mockResolvedValue(row({ meta_ad_ids: ids }));
    expect(await service.getForBusiness(OWN, BOOST)).toEqual({ available: false, preview_url: null });
    expect(meta.getAdPreviewShareableLink).not.toHaveBeenCalled();
  });

  it('returns unavailable (not an error) when Meta fails, and retries after the short miss TTL', async () => {
    meta.getAdPreviewShareableLink.mockRejectedValueOnce(new Error('Meta down'));
    const t0 = Date.now();
    expect(await service.getForBusiness(OWN, BOOST, t0)).toEqual({ available: false, preview_url: null });
    expect(await service.getForBusiness(OWN, BOOST, t0 + 1000)).toEqual({ available: false, preview_url: null });
    expect(meta.getAdPreviewShareableLink).toHaveBeenCalledTimes(1);
    expect(await service.getForBusiness(OWN, BOOST, t0 + AD_PREVIEW_MISS_TTL_MS + 1000)).toEqual({
      available: true,
      preview_url: LINK,
    });
  });

  it('returns unavailable when Meta has no https preview link', async () => {
    meta.getAdPreviewShareableLink.mockResolvedValue(null);
    expect(await service.getForBusiness(OWN, BOOST)).toEqual({ available: false, preview_url: null });
  });

  it('rejects a boost of another business', async () => {
    await expect(service.getForBusiness(OTHER, BOOST)).rejects.toBeInstanceOf(ForbiddenException);
    expect(meta.getAdPreviewShareableLink).not.toHaveBeenCalled();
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
