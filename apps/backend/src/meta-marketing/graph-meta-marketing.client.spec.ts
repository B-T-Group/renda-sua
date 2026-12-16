import { createHmac } from 'crypto';
import { encodeForm, GraphMetaMarketingClient, normalizeAdAccountId, toMetaError } from './graph-meta-marketing.client';
import { createMetaMarketingClient, hasMetaMarketingCredentials } from './meta-marketing.module';
import { MetaApiError } from './meta-marketing.types';
import { StubMetaMarketingClient } from './stub-meta-marketing.client';

const config = {
  accessToken: 'tok',
  adAccountId: '123',
  pageId: 'page1',
  instagramUserId: 'ig1',
  appSecret: 'shh',
  apiVersion: 'v23.0',
};

function mockHttp() {
  return {
    post: jest.fn().mockResolvedValue({ data: { id: 'x1' } }),
    get: jest.fn().mockResolvedValue({ data: {} }),
  };
}

describe('GraphMetaMarketingClient', () => {
  it('creates campaign, ad set and ad PAUSED only, on the act_ account', async () => {
    const http = mockHttp();
    const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
    await client.createCampaign({ name: 'c' });
    await client.createAdSet({
      name: 's', campaignId: 'c1', lifetimeBudgetMinor: 2300, startTime: 'a', endTime: 'b',
      targeting: { geo_locations: { location_types: ['home'] }, age_min: 18, publisher_platforms: ['facebook'], targeting_automation: { advantage_audience: 0 } },
    });
    await client.createAd({ name: 'a', adSetId: 's1', creativeId: 'cr1' });
    const paths = http.post.mock.calls.map((c) => c[0]);
    expect(paths).toEqual(['/act_123/campaigns', '/act_123/adsets', '/act_123/ads']);
    for (const call of http.post.mock.calls) {
      const form = new URLSearchParams(call[1]);
      expect(form.get('status')).toBe('PAUSED');
      expect(String(call[1])).not.toContain('ACTIVE');
    }
    const campaign = new URLSearchParams(http.post.mock.calls[0][1]);
    expect(campaign.get('objective')).toBe('OUTCOME_TRAFFIC');
    expect(campaign.get('special_ad_categories')).toBe('[]');
    const adset = new URLSearchParams(http.post.mock.calls[1][1]);
    expect(adset.get('lifetime_budget')).toBe('2300');
    expect(JSON.parse(adset.get('targeting') as string).targeting_automation.advantage_audience).toBe(0);
  });

  it('sends appsecret_proof with the token', async () => {
    const http = mockHttp();
    const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
    await client.createCampaign({ name: 'c' });
    const params = http.post.mock.calls[0][2].params;
    expect(params.access_token).toBe('tok');
    expect(params.appsecret_proof).toBe(createHmac('sha256', 'shh').update('tok').digest('hex'));
  });

  it('refuses to write ACTIVE', async () => {
    const client = new GraphMetaMarketingClient(config, mockHttp() as never, async () => undefined);
    await expect(client.setStatus('c1', 'ACTIVE' as never)).rejects.toThrow(/Refusing/);
  });

  it('retries throttling errors, then succeeds', async () => {
    const http = mockHttp();
    http.post
      .mockRejectedValueOnce({ response: { status: 400, data: { error: { message: 'slow down', code: 17 } } } })
      .mockResolvedValueOnce({ data: { id: 'c9' } });
    const sleep = jest.fn().mockResolvedValue(undefined);
    const client = new GraphMetaMarketingClient(config, http as never, sleep);
    await expect(client.createCampaign({ name: 'c' })).resolves.toEqual({ id: 'c9' });
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('does not retry permanent errors', async () => {
    const http = mockHttp();
    http.post.mockRejectedValue({ response: { status: 400, data: { error: { message: 'Invalid parameter', code: 100, error_subcode: 1487 } } } });
    const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
    await expect(client.createCampaign({ name: 'c' })).rejects.toMatchObject({ code: 100, subcode: 1487 });
    expect(http.post).toHaveBeenCalledTimes(1);
  });

  it('builds a carousel creative under the Rendasua Page and Instagram', async () => {
    const http = mockHttp();
    const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
    await client.createCreative({
      name: 'cr', format: 'carousel', link: 'https://rendasua.com/store/l1', message: 'm', headline: 'h', callToAction: 'ORDER_NOW',
      cards: [{ link: 'https://rendasua.com/store/l1', imageHash: 'h1' }, { link: 'https://rendasua.com/store/l1', imageHash: 'h2' }],
    });
    const spec = JSON.parse(new URLSearchParams(http.post.mock.calls[0][1]).get('object_story_spec') as string);
    expect(spec.page_id).toBe('page1');
    expect(spec.instagram_user_id).toBe('ig1');
    expect(spec.link_data.child_attachments).toHaveLength(2);
  });

  it('helpers', () => {
    expect(normalizeAdAccountId('act_5')).toBe('act_5');
    expect(normalizeAdAccountId('5')).toBe('act_5');
    expect(encodeForm({ a: 1, b: { c: 2 }, d: undefined })).toBe('a=1&b=%7B%22c%22%3A2%7D');
    expect(toMetaError({ message: 'net' })).toMatchObject({ isTransient: true });
    expect(toMetaError({ response: { status: 400, data: { error: { code: 4, message: 'x' } } } })).toMatchObject({ isRateLimit: true });
    expect(toMetaError(new MetaApiError('m'))).toBeInstanceOf(MetaApiError);
  });
});

describe('createMetaMarketingClient', () => {
  it('uses the stub without full credentials (and always in tests)', () => {
    expect(hasMetaMarketingCredentials({ accessToken: 't', adAccountId: '', pageId: 'p' })).toBe(false);
    expect(createMetaMarketingClient({ ...config, pageId: '' })).toBeInstanceOf(StubMetaMarketingClient);
    expect(createMetaMarketingClient(config)).toBeInstanceOf(StubMetaMarketingClient);
  });
});
