import { createHmac } from 'crypto';
import {
  adPayload,
  adSetPayload,
  campaignPayload,
  catalogCreativePayload,
  encodeForm,
  graphErrorMessage,
  GraphMetaMarketingClient,
  normalizeAdAccountId,
  productSetPayload,
  TEMPLATE_CREATIVE_FEATURES,
  toMetaError,
} from './graph-meta-marketing.client';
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
  catalogId: 'cat1',
  appId: 'app1',
  appStoreUrls: ['http://play.google.com/store/apps/details?id=com.rendasua.agent', 'http://itunes.apple.com/app/id6760085423'],
};

const TARGETING = {
  geo_locations: {
    custom_locations: [{ latitude: 4.05, longitude: 9.7, radius: 10, distance_unit: 'kilometer' as const }],
    location_types: ['home' as const, 'recent' as const],
  },
  age_min: 18,
  age_max: 65,
  brand_safety_content_filter_levels: ['FACEBOOK_RELAXED', 'AN_RELAXED'],
  targeting_automation: { advantage_audience: 1 as const },
};
const PROMOTED = {
  product_set_id: 'ps1',
  application_id: 'app1',
  custom_event_type: 'CONTENT_VIEW' as const,
  object_store_urls: config.appStoreUrls,
};
const CREATIVE_INPUT = {
  name: 'cr',
  productSetId: 'ps1',
  link: 'https://rendasua.com/store/l1?utm_source=meta',
  message: '{{product.name}} · Chez X',
  headline: '{{product.name}}',
  callToAction: 'ORDER_NOW' as const,
  appId: 'app1',
  urlTags: 'utm_source=meta&utm_medium=paid&utm_campaign=boost_b1',
};

function mockHttp() {
  return {
    post: jest.fn().mockResolvedValue({ data: { id: 'x1' } }),
    get: jest.fn().mockResolvedValue({ data: {} }),
  };
}

describe('GraphMetaMarketingClient', () => {
  it('creates campaign, ad set, creative and ad PAUSED only, on the act_ account; product set on the catalog', async () => {
    const http = mockHttp();
    const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
    await client.createProductSet({ catalogId: 'cat1', name: 'ps', filter: { custom_label_0: { eq: 'biz1' } } });
    await client.createCampaign({ name: 'c', productCatalogId: 'cat1' });
    await client.createAdSet({ name: 's', campaignId: 'c1', lifetimeBudgetMinor: 2300, startTime: 'a', endTime: 'b', targeting: TARGETING, promotedObject: PROMOTED });
    await client.createCatalogCreative(CREATIVE_INPUT);
    await client.createAd({ name: 'a', adSetId: 's1', creativeId: 'cr1' });
    const paths = http.post.mock.calls.map((c) => c[0]);
    expect(paths).toEqual(['/cat1/product_sets', '/act_123/campaigns', '/act_123/adsets', '/act_123/adcreatives', '/act_123/ads']);
    for (const call of http.post.mock.calls) expect(String(call[1])).not.toContain('ACTIVE');
    for (const i of [1, 2, 4]) expect(new URLSearchParams(http.post.mock.calls[i][1]).get('status')).toBe('PAUSED');
    const adset = new URLSearchParams(http.post.mock.calls[2][1]);
    expect(JSON.parse(adset.get('promoted_object') as string)).toEqual(PROMOTED);
  });

  it('campaign payload: Sales objective on the catalog (template), budget on the ad set', () => {
    expect(campaignPayload({ name: 'c', productCatalogId: 'cat1' })).toEqual({
      name: 'c',
      objective: 'OUTCOME_SALES',
      buying_type: 'AUCTION',
      special_ad_categories: [],
      promoted_object: { product_catalog_id: 'cat1' },
      is_adset_budget_sharing_enabled: false,
      status: 'PAUSED',
    });
    expect(campaignPayload({ name: 'c', productCatalogId: 'cat1', spendCapMinor: 14000 }).spend_cap).toBe(14000);
  });

  it('ad set payload: lifetime budget, template optimisation and app promoted object, area targeting', () => {
    expect(
      adSetPayload({ name: 's', campaignId: 'c1', lifetimeBudgetMinor: 5700, startTime: 'a', endTime: 'b', targeting: TARGETING, promotedObject: PROMOTED })
    ).toEqual({
      name: 's',
      campaign_id: 'c1',
      lifetime_budget: 5700,
      start_time: 'a',
      end_time: 'b',
      billing_event: 'IMPRESSIONS',
      optimization_goal: 'OFFSITE_CONVERSIONS',
      bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
      promoted_object: {
        product_set_id: 'ps1',
        application_id: 'app1',
        custom_event_type: 'CONTENT_VIEW',
        object_store_urls: ['http://play.google.com/store/apps/details?id=com.rendasua.agent', 'http://itunes.apple.com/app/id6760085423'],
      },
      attribution_spec: [
        { event_type: 'CLICK_THROUGH', window_days: 7 },
        { event_type: 'VIEW_THROUGH', window_days: 1 },
      ],
      targeting: TARGETING,
      status: 'PAUSED',
    });
  });

  it('product set payload: name and filter only', () => {
    const filter = { and: [{ custom_label_0: { eq: 'biz1' } }, { retailer_id: { is_not_any: ['inv-beer'] } }] };
    expect(productSetPayload({ catalogId: 'cat1', name: 'ps', filter })).toEqual({ name: 'ps', filter });
  });

  it('catalog creative payload: the template carousel with app deep links and web fallback', () => {
    expect(catalogCreativePayload(CREATIVE_INPUT, { pageId: 'page1', instagramUserId: 'ig1' })).toEqual({
      name: 'cr',
      object_story_spec: {
        page_id: 'page1',
        instagram_user_id: 'ig1',
        template_data: {
          link: 'https://rendasua.com/store/l1?utm_source=meta',
          message: '{{product.name}} · Chez X',
          name: '{{product.name}}',
          call_to_action: { type: 'ORDER_NOW' },
          multi_share_end_card: false,
          format_option: 'carousel_images_multi_items',
        },
      },
      asset_feed_spec: { ad_formats: ['CAROUSEL', 'COLLECTION'], optimization_type: 'FORMAT_AUTOMATION' },
      product_set_id: 'ps1',
      template_url_spec: {
        android: { url: '{{product.url}}' },
        ios: { url: '{{product.url}}' },
        config: { app_id: 'app1' },
      },
      applink_treatment: 'deeplink_with_web_fallback',
      degrees_of_freedom_spec: { creative_features_spec: TEMPLATE_CREATIVE_FEATURES },
      url_tags: 'utm_source=meta&utm_medium=paid&utm_campaign=boost_b1',
    });
    expect(catalogCreativePayload(CREATIVE_INPUT, { pageId: 'page1', instagramUserId: '' }).object_story_spec).not.toHaveProperty('instagram_user_id');
  });

  it('ad payload', () => {
    expect(adPayload({ name: 'a', adSetId: 's1', creativeId: 'cr1' })).toEqual({ name: 'a', adset_id: 's1', creative: { creative_id: 'cr1' }, status: 'PAUSED' });
  });

  it('reads catalog products with the product set filter (read only)', async () => {
    const http = mockHttp();
    http.get.mockResolvedValue({ data: { data: [{ id: 'p1', retailer_id: 'inv1' }] } });
    const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
    await expect(client.findCatalogProducts({ catalogId: 'cat1', filter: { custom_label_0: { eq: 'biz1' } }, limit: 5 })).resolves.toEqual([
      { id: 'p1', retailer_id: 'inv1' },
    ]);
    expect(http.get.mock.calls[0][0]).toBe('/cat1/products');
    expect(http.get.mock.calls[0][1].params).toMatchObject({ filter: '{"custom_label_0":{"eq":"biz1"}}', limit: 5 });
    expect(http.post).not.toHaveBeenCalled();
  });

  it('sends appsecret_proof with the token', async () => {
    const http = mockHttp();
    const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
    await client.createCampaign({ name: 'c', productCatalogId: 'cat1' });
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
    await expect(client.createCampaign({ name: 'c', productCatalogId: 'cat1' })).resolves.toEqual({ id: 'c9' });
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('does not retry permanent errors', async () => {
    const http = mockHttp();
    http.post.mockRejectedValue({ response: { status: 400, data: { error: { message: 'Invalid parameter', code: 100, error_subcode: 1487 } } } });
    const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
    await expect(client.createCampaign({ name: 'c', productCatalogId: 'cat1' })).rejects.toMatchObject({ code: 100, subcode: 1487 });
    expect(http.post).toHaveBeenCalledTimes(1);
  });

  it('does not retry catalog permission errors', async () => {
    const http = mockHttp();
    http.post.mockRejectedValue({
      response: { status: 403, data: { error: { message: '(#200) Permissions error', code: 200 } } },
    });
    const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
    await expect(
      client.createProductSet({ catalogId: 'cat1', name: 'ps', filter: { custom_label_0: { eq: 'biz1' } } })
    ).rejects.toMatchObject({ code: 200, httpStatus: 403 });
    expect(http.post).toHaveBeenCalledTimes(1);
  });

  describe('getAdStatuses', () => {
    const adError = (message: string) => ({ response: { status: 400, data: { error: { message, code: 100 } } } });

    it('returns [] and makes no request for empty input', async () => {
      const http = mockHttp();
      const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
      await expect(client.getAdStatuses([])).resolves.toEqual([]);
      expect(http.get).not.toHaveBeenCalled();
    });

    it('reads each ad individually via GET /{ad-id} and never uses the deprecated ?ids= batch', async () => {
      const http = mockHttp();
      http.get.mockImplementation(async (path: string) => ({
        data: { id: path.slice(1), effective_status: path === '/a1' ? 'ACTIVE' : 'PENDING_REVIEW', ad_review_feedback: null },
      }));
      const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
      await expect(client.getAdStatuses(['a1', 'a2'])).resolves.toEqual([
        { id: 'a1', effective_status: 'ACTIVE', ad_review_feedback: null },
        { id: 'a2', effective_status: 'PENDING_REVIEW', ad_review_feedback: null },
      ]);
      expect(http.get.mock.calls.map((c) => c[0])).toEqual(['/a1', '/a2']);
      for (const call of http.get.mock.calls) {
        expect(call[1].params).toMatchObject({ fields: 'id,effective_status,ad_review_feedback', access_token: 'tok' });
        expect(call[1].params.ids).toBeUndefined();
      }
    });

    it('deduplicates ids and reads at most 50', async () => {
      const http = mockHttp();
      http.get.mockImplementation(async (path: string) => ({ data: { id: path.slice(1), effective_status: 'ACTIVE' } }));
      const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
      const many = Array.from({ length: 60 }, (_, i) => 'ad' + i);
      const out = await client.getAdStatuses(['ad0', ...many]);
      expect(out).toHaveLength(50);
      expect(http.get).toHaveBeenCalledTimes(50);
    });

    it('skips an ad that fails to read and still returns the others', async () => {
      const http = mockHttp();
      http.get.mockImplementation(async (path: string) => {
        if (path === '/gone') throw adError('Unsupported get request. Object does not exist');
        return { data: { id: path.slice(1), effective_status: 'ACTIVE', ad_review_feedback: null } };
      });
      const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
      await expect(client.getAdStatuses(['a1', 'gone', 'a2'])).resolves.toEqual([
        { id: 'a1', effective_status: 'ACTIVE', ad_review_feedback: null },
        { id: 'a2', effective_status: 'ACTIVE', ad_review_feedback: null },
      ]);
    });

    it('rethrows when every requested ad fails, so the sync does not record empty statuses', async () => {
      const http = mockHttp();
      http.get.mockRejectedValue(adError('The ids query parameter is deprecated'));
      const client = new GraphMetaMarketingClient(config, http as never, async () => undefined);
      await expect(client.getAdStatuses(['a1', 'a2'])).rejects.toMatchObject({ code: 100 });
    });
  });

  it('helpers', () => {
    expect(normalizeAdAccountId('act_5')).toBe('act_5');
    expect(normalizeAdAccountId('5')).toBe('act_5');
    expect(encodeForm({ a: 1, b: { c: 2 }, d: undefined })).toBe('a=1&b=%7B%22c%22%3A2%7D');
    expect(toMetaError({ message: 'net' })).toMatchObject({ isTransient: true });
    expect(toMetaError({ response: { status: 400, data: { error: { code: 4, message: 'x' } } } })).toMatchObject({ isRateLimit: true });
    expect(toMetaError(new MetaApiError('m'))).toBeInstanceOf(MetaApiError);
    expect(
      graphErrorMessage({
        message: 'Invalid parameter',
        error_user_title: 'Invalid Ad Set',
        error_user_msg: 'Your promoted object must include a product set ID.',
      })
    ).toBe('Invalid parameter: Invalid Ad Set — Your promoted object must include a product set ID.');
    expect(
      toMetaError({
        response: {
          status: 400,
          data: {
            error: {
              message: 'Invalid parameter',
              code: 100,
              error_user_msg: 'Your promoted object must include a product set ID.',
            },
          },
        },
      })
    ).toMatchObject({
      code: 100,
      httpStatus: 400,
      message: 'Invalid parameter: Your promoted object must include a product set ID.',
    });
  });
});

describe('createMetaMarketingClient', () => {
  it('uses the stub without full credentials (and always in tests)', () => {
    expect(hasMetaMarketingCredentials({ accessToken: 't', adAccountId: '', pageId: 'p' })).toBe(false);
    expect(createMetaMarketingClient({ ...config, pageId: '' })).toBeInstanceOf(StubMetaMarketingClient);
    expect(createMetaMarketingClient(config)).toBeInstanceOf(StubMetaMarketingClient);
  });
});

describe('GraphMetaMarketingClient.getAdPreviewIframe', () => {
  const client = (http: ReturnType<typeof mockHttp>) =>
    new GraphMetaMarketingClient(config, http as never, async () => undefined);
  const body = (src: string, size = ' width="320" height="580"') =>
    '<iframe src="' + src + '"' + size + ' scrolling="yes" style="border: none;"></iframe>';

  it('reads GET /{adId}/previews?ad_format=MOBILE_FEED_STANDARD, parses the iframe and unescapes &amp;', async () => {
    const http = mockHttp();
    http.get.mockResolvedValue({
      data: { data: [{ body: body('https://business.facebook.com/ads/api/preview_iframe.php?d=abc&amp;t=xyz&amp;locale=fr_FR') }]},
    });
    expect(await client(http).getAdPreviewIframe('120251865105830167')).toEqual({
      url: 'https://business.facebook.com/ads/api/preview_iframe.php?d=abc&t=xyz&locale=fr_FR',
      width: 320,
      height: 580,
    });
    expect(http.get).toHaveBeenCalledWith(
      '/120251865105830167/previews',
      expect.objectContaining({ params: expect.objectContaining({ ad_format: 'MOBILE_FEED_STANDARD' }) })
    );
  });

  it('accepts facebook.com and its subdomains, and returns null sizes when width/height are missing', async () => {
    const http = mockHttp();
    http.get.mockResolvedValueOnce({ data: { data: [{ body: body('https://www.facebook.com/ads/preview?x=1', '') }] } });
    expect(await client(http).getAdPreviewIframe('123')).toEqual({ url: 'https://www.facebook.com/ads/preview?x=1', width: null, height: null });
    http.get.mockResolvedValueOnce({ data: { data: [{ body: body('https://facebook.com/ads/preview?x=1', " width='335' height='450'") }] } });
    expect(await client(http).getAdPreviewIframe('123')).toEqual({ url: 'https://facebook.com/ads/preview?x=1', width: 335, height: 450 });
  });

  it('rejects non-https URLs and hosts outside *.facebook.com', async () => {
    const http = mockHttp();
    for (const src of [
      'http://business.facebook.com/ads/api/preview_iframe.php?d=abc',
      'https://evil.example.com/preview',
      'https://facebook.com.evil.example/preview',
      'https://notfacebook.com/preview',
      'https://business.facebook.com@evil.example.com/preview',
      'javascript:alert(1)',
      'not a url',
    ]) {
      http.get.mockResolvedValueOnce({ data: { data: [{ body: body(src) }] } });
      expect(await client(http).getAdPreviewIframe('123')).toBeNull();
    }
  });

  it('returns null when Meta sends no preview body or no iframe', async () => {
    const http = mockHttp();
    http.get.mockResolvedValueOnce({ data: [] });
    expect(await client(http).getAdPreviewIframe('123')).toBeNull();
    http.get.mockResolvedValueOnce({ data: { data: [{ body: '<div>no iframe</div>' }] } });
    expect(await client(http).getAdPreviewIframe('123')).toBeNull();
  });

  it('returns null (never throws) on a Meta error, and skips non-numeric ids', async () => {
    const http = mockHttp();
    http.get.mockRejectedValue(new Error('boom'));
    expect(await client(http).getAdPreviewIframe('123')).toBeNull();
    http.get.mockClear();
    expect(await client(http).getAdPreviewIframe('../me')).toBeNull();
    expect(http.get).not.toHaveBeenCalled();
  });
});
