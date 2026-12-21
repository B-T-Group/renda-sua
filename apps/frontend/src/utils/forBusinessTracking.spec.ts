import {
  buildBusinessSignupHref,
  buildForBusinessMetadata,
  getForBusinessAttribution,
  postForBusinessSiteEvent,
  readAttributionFromSearch,
  resetForBusinessPageViewGuard,
  shouldSendForBusinessPageView,
  trackMetaLead,
} from './forBusinessTracking';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('forBusinessTracking', () => {
  beforeEach(() => resetForBusinessPageViewGuard());

  it('reads only utm_* and fbclid, trimmed', () => {
    expect(
      readAttributionFromSearch(
        '?intent=x&utm_source=%20facebook%20&utm_medium=paid&utm_campaign=m1&utm_content=v2&utm_term=shop&fbclid=abc123&persona=business'
      )
    ).toEqual({
      utm_source: 'facebook',
      utm_medium: 'paid',
      utm_campaign: 'm1',
      utm_content: 'v2',
      utm_term: 'shop',
      fbclid: 'abc123',
    });
    expect(readAttributionFromSearch('')).toEqual({});
  });

  it('remembers attribution for the tab session when the URL later loses it', () => {
    const storage = memoryStorage();
    expect(getForBusinessAttribution('?utm_source=facebook&fbclid=xyz', storage)).toEqual({
      utm_source: 'facebook',
      fbclid: 'xyz',
    });
    expect(getForBusinessAttribution('', storage)).toEqual({
      utm_source: 'facebook',
      fbclid: 'xyz',
    });
  });

  it('builds the business signup link with intent=business_sell and preserved attribution', () => {
    expect(buildBusinessSignupHref({})).toBe('/signup?intent=business_sell');
    expect(
      buildBusinessSignupHref({ utm_source: 'facebook', utm_campaign: 'marchands qc', fbclid: ' IwAR 1 '.trim() })
    ).toBe('/signup?intent=business_sell&utm_source=facebook&utm_campaign=marchands+qc&fbclid=IwAR+1');
    expect(buildBusinessSignupHref({ utm_source: 'fb' }, 'business_rent')).toBe(
      '/signup?intent=business_rent&utm_source=fb'
    );
  });

  it('builds bounded metadata and drops invalid locale/market', () => {
    expect(
      buildForBusinessMetadata({
        attribution: { utm_source: 'facebook' },
        referrer: ' https://l.facebook.com/ ',
        locale: 'fr-CA',
        market: 'ca',
      })
    ).toEqual({
      utm_source: 'facebook',
      referrer: 'https://l.facebook.com/',
      locale: 'fr',
      market: 'CA',
    });
    expect(
      buildForBusinessMetadata({ attribution: {}, locale: '1', market: 'Canada' })
    ).toEqual({});
  });

  it('adds cta_location and target_intent for CTA clicks', () => {
    expect(
      buildForBusinessMetadata({ attribution: { fbclid: 'c1' }, ctaLocation: 'pricing' })
    ).toEqual({ fbclid: 'c1', cta_location: 'pricing', target_intent: 'business_sell' });
  });

  it('posts with keepalive and the anonymous id, without a subject', () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true });
    (globalThis as unknown as Record<string, unknown>).fetch = fetchMock;
    postForBusinessSiteEvent('for_business.page_viewed', { utm_source: 'facebook' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/track-site-event$/);
    expect(init.method).toBe('POST');
    expect(init.keepalive).toBe(true);
    expect(init.headers['X-Anonymous-Id']).toBeTruthy();
    const body = JSON.parse(init.body);
    expect(body).toEqual({
      eventType: 'for_business.page_viewed',
      metadata: { utm_source: 'facebook' },
    });
    expect(body.subjectType).toBeUndefined();
  });

  it('never throws when fetch fails', () => {
    (globalThis as unknown as Record<string, unknown>).fetch = jest.fn(() => {
      throw new Error('offline');
    });
    expect(() => postForBusinessSiteEvent('for_business.cta_clicked', {})).not.toThrow();
  });

  it('fires Meta Pixel Lead when fbq exists and is a no-op otherwise', () => {
    const fbq = jest.fn();
    (window as unknown as Record<string, unknown>).fbq = fbq;
    trackMetaLead('hero');
    expect(fbq).toHaveBeenCalledWith('track', 'Lead', {
      content_name: 'for_business',
      content_category: 'hero',
    });
    delete (window as unknown as Record<string, unknown>).fbq;
    expect(() => trackMetaLead('hero')).not.toThrow();
  });

  it('guards the page view against StrictMode double effects but allows a later visit', () => {
    expect(shouldSendForBusinessPageView(10_000)).toBe(true);
    expect(shouldSendForBusinessPageView(10_050)).toBe(false);
    expect(shouldSendForBusinessPageView(13_000)).toBe(true);
  });
});
