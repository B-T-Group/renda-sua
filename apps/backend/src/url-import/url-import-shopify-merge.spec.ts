const mockSafeUrlFetch = jest.fn();
jest.mock('./safe-url-fetch.util', () => {
  const actual = jest.requireActual('./safe-url-fetch.util');
  return {
    ...actual,
    safeUrlFetch: (...args: unknown[]) => mockSafeUrlFetch(...args),
  };
});

import { UrlImportService } from './url-import.service';
import { SafeUrlFetchError } from './safe-url-fetch.util';
import { URL_IMPORT_ERROR_CODES, URL_IMPORT_MAX_HTML_BYTES } from './url-import.constants';
import type { UrlImportSession } from './url-import.types';

const COLLECTION_URL = 'https://store.example.com/collections/summer';
const SHOPIFY_JSON_URL =
  'https://store.example.com/collections/summer/products.json?limit=50';
const EMPTY_HTML = '<html><body>Summer collection</body></html>';
const TWO_PRODUCT_HTML = `<html><head>
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"ItemList","itemListElement":[
  {"@type":"Product","name":"HTML Shirt","description":"Cotton shirt.","category":"Shirts",
   "offers":{"@type":"Offer","price":"20","priceCurrency":"USD"}},
  {"@type":"Product","name":"HTML Pants","description":"Linen pants.","category":"Pants",
   "offers":{"@type":"Offer","price":"30","priceCurrency":"USD"}}
]}
</script></head><body></body></html>`;
const ONE_PRODUCT_HTML = `<html><head>
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"Product","name":"HTML Shirt",
"description":"Cotton shirt.","category":"Shirts",
"offers":{"@type":"Offer","price":"20","priceCurrency":"USD"}}
</script></head><body></body></html>`;

const SHOPIFY_PAYLOAD = {
  products: [
    {
      title: 'Linen Shirt',
      handle: 'linen-shirt',
      vendor: 'Maison Sol',
      product_type: 'Shirts',
      body_html: '<p>Breathable linen.</p>',
      variants: [{ sku: 'LIN-1', price: '45.00' }],
      images: [{ src: 'https://cdn.shopify.com/linen.jpg' }],
    },
  ],
};

describe('UrlImportService Shopify JSON merge', () => {
  function session(url: string): UrlImportSession {
    const now = '2026-12-28T00:00:00.000Z';
    return {
      sessionId: 'sess-1',
      businessId: 'biz-1',
      userId: 'user-1',
      sourceUrl: url,
      finalUrl: null,
      businessCurrency: 'USD',
      status: 'scanning',
      progress: 10,
      stage: 'fetching_page',
      errorCode: null,
      errorMessage: null,
      maxProducts: 20,
      totalFoundBeforeCap: 0,
      removedIntraPageDuplicates: 0,
      truncatedByCap: false,
      aiCleanupAvailable: false,
      candidates: [],
      createStatus: 'idle',
      createProgress: 0,
      createTotalSelected: 0,
      createCompletedCount: 0,
      createResults: [],
      createdAt: now,
      updatedAt: now,
    };
  }

  function harness() {
    const saved: UrlImportSession[] = [];
    const sessionStore = {
      saveSession: jest.fn(async (s: UrlImportSession) => {
        saved.push(JSON.parse(JSON.stringify(s)));
      }),
      refundScanRateLimit: jest.fn().mockResolvedValue(undefined),
    };
    const service = new UrlImportService(
      sessionStore as never,
      { complete: jest.fn().mockResolvedValue({ text: '[]' }) } as never,
      {
        resolveBusinessCurrency: jest.fn().mockResolvedValue('USD'),
        executeQuery: jest.fn().mockResolvedValue({ items: [], item_url_imports: [] }),
      } as never,
      { listCategoryTree: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      {} as never,
      {} as never,
      { get: jest.fn() } as never
    );
    jest.spyOn(service as any, 'extractOrNormalizeWithAi').mockResolvedValue([]);
    return { service, sessionStore, saved };
  }

  function htmlPage(url: string, html: string) {
    return {
      finalUrl: url,
      statusCode: 200,
      contentType: 'text/html',
      headers: {},
      body: Buffer.from(html),
    };
  }

  beforeEach(() => {
    mockSafeUrlFetch.mockReset();
  });

  it('fetches Shopify JSON through the SSRF-safe client when HTML has fewer than two products', async () => {
    const h = harness();
    mockSafeUrlFetch.mockImplementation(async (url: string) => {
      if (url === SHOPIFY_JSON_URL) {
        return {
          finalUrl: url,
          statusCode: 200,
          contentType: 'application/json',
          headers: {},
          body: Buffer.from(JSON.stringify(SHOPIFY_PAYLOAD)),
        };
      }
      return htmlPage(url, EMPTY_HTML);
    });

    const scan = session(COLLECTION_URL);
    await h.service.runScan(scan);

    expect(mockSafeUrlFetch).toHaveBeenCalledWith(
      SHOPIFY_JSON_URL,
      expect.objectContaining({
        maxBytes: URL_IMPORT_MAX_HTML_BYTES,
        accept: 'application/json',
        overallTimeoutMs: 6000,
      })
    );
    expect(scan.status).toBe('ready');
    expect(scan.candidates).toEqual([
      expect.objectContaining({
        name: 'Linen Shirt',
        sku: 'LIN-1',
        sourceImageUrl: 'https://cdn.shopify.com/linen.jpg',
      }),
    ]);
  });

  it('keeps HTML products when the Shopify JSON fetch fails', async () => {
    const h = harness();
    mockSafeUrlFetch.mockImplementation(async (url: string) => {
      if (url.includes('products.json') || url.endsWith('.json')) {
        throw new SafeUrlFetchError(
          URL_IMPORT_ERROR_CODES.FETCH_FAILED,
          'Shopify JSON unavailable'
        );
      }
      return htmlPage(url, ONE_PRODUCT_HTML);
    });

    const scan = session('https://store.example.com/products/html-shirt');
    await h.service.runScan(scan);

    expect(scan.status).toBe('ready');
    expect(scan.candidates.map((c) => c.name)).toEqual(['HTML Shirt']);
    expect(h.sessionStore.refundScanRateLimit).not.toHaveBeenCalled();
  });

  it('does not fetch Shopify JSON when HTML already has two products', async () => {
    const h = harness();
    mockSafeUrlFetch.mockImplementation(async (url: string) => htmlPage(url, TWO_PRODUCT_HTML));

    const scan = session(COLLECTION_URL);
    await h.service.runScan(scan);

    expect(mockSafeUrlFetch).toHaveBeenCalledTimes(1);
    expect(mockSafeUrlFetch.mock.calls[0][0]).toBe(COLLECTION_URL);
    expect(scan.candidates.map((c) => c.name).sort()).toEqual(['HTML Pants', 'HTML Shirt']);
  });
  function shopifyItems(count: number) {
    return Array.from({ length: count }, (_, i) => ({
      title: 'Catalog item Article' + String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)) + 'zz',
      handle: 'catalog-' + i,
      vendor: 'Maison Sol',
      product_type: 'Shirts',
      body_html: 'Cotton shirt ' + i,
      variants: [{ sku: 'SKU-' + i, price: '45.00' }],
      images: [{ src: 'https://cdn.shopify.com/catalog-' + i + '.jpg' }],
    }));
  }

  function shopifyHtml(count: number) {
    const items = shopifyItems(count).reverse().map((p) => ({
      '@type': 'Product',
      name: p.title,
      url: 'https://store.example.com/products/' + p.handle,
      offers: { '@type': 'Offer', price: '45.00', priceCurrency: 'USD' },
    }));
    return (
      '<html><body><script>window.Shopify.shop = "store";</script>' +
      '<script type="application/ld+json">' +
      JSON.stringify(items) +
      '</script></body></html>'
    );
  }

  it('supplements a short Shopify collection up to 40 products while preserving page order', async () => {
    const h = harness();
    mockSafeUrlFetch.mockImplementation(async (url: string) => {
      if (url === SHOPIFY_JSON_URL) {
        return {
          ...htmlPage(url, JSON.stringify({ products: shopifyItems(50) })),
          contentType: 'application/json',
        };
      }
      return htmlPage(url, shopifyHtml(12));
    });
    const scan = session(COLLECTION_URL);
    await h.service.runScan(scan);
    expect(mockSafeUrlFetch).toHaveBeenCalledTimes(2);
    expect(scan.status).toBe('ready');
    expect(scan.candidates).toHaveLength(40);
    expect(scan.candidates[0]).toMatchObject({
      name: shopifyItems(12)[11].title,
      description: 'Cotton shirt 11',
      variantCount: 1,
      sourceImageUrl: 'https://cdn.shopify.com/catalog-11.jpg',
    });
    expect(new Set(scan.candidates.map((c) => c.name)).size).toBe(40);
    expect(scan.candidates.every((c) => c.variantCount === 1)).toBe(true);
    expect(scan.truncatedByCap).toBe(true);
  });

  it('does not fetch extra Shopify JSON when the page already has 40 products or is a later page', async () => {
    for (const [url, count] of [
      [COLLECTION_URL, 45],
      [COLLECTION_URL + '?page=2', 12],
    ] as const) {
      mockSafeUrlFetch.mockReset();
      mockSafeUrlFetch.mockImplementation(async (u: string) =>
        htmlPage(u, shopifyHtml(count))
      );
      const h = harness();
      const scan = session(url);
      await h.service.runScan(scan);
      expect(mockSafeUrlFetch).toHaveBeenCalledTimes(1);
      expect(scan.candidates).toHaveLength(Math.min(count, 40));
    }
  });

  it('keeps Shopify HTML products if the supplementary JSON request fails', async () => {
    const h = harness();
    mockSafeUrlFetch.mockImplementation(async (url: string) => {
      if (url === SHOPIFY_JSON_URL) throw new Error('unavailable');
      return htmlPage(url, shopifyHtml(12));
    });
    const scan = session(COLLECTION_URL);
    await h.service.runScan(scan);
    expect(scan.status).toBe('ready');
    expect(scan.candidates).toHaveLength(12);
  });

  it('extracts 40 unstructured products with AI and recovers complete products after truncation', async () => {
    const h = harness();
    (h.service as any).extractOrNormalizeWithAi.mockRestore();
    const complete = (h.service as any).bedrockLunaService.complete as jest.Mock;
    const products = shopifyItems(45).map((p) => ({
      name: p.title,
      price: 45,
      currency: 'USD',
      description: 'Cotton shirt.',
      category_hint: 'Shirts',
    }));
    mockSafeUrlFetch.mockImplementation(async (url: string) =>
      htmlPage(url, '<html><body>Catalog products</body></html>')
    );
    complete.mockResolvedValueOnce({ text: JSON.stringify({ products }) });
    const scan = session('https://store.example.com/catalog');
    await h.service.runScan(scan);
    expect(scan.candidates).toHaveLength(40);
    const request = complete.mock.calls[0][0];
    expect(request.maxTokens).toBe(8000);
    expect(request.timeoutMs).toBe(50000);
    expect(request.messages[0].content).toContain(
      'Extract at most 40 unique products'
    );

    const truncated =
      '{"products":[' +
      JSON.stringify({
        ...products[0],
        description: 'Quoted "text", escaped \\ and braces } ] {',
      }) +
      ',' +
      JSON.stringify(products[1]) +
      ',{"name":"Unfinished';
    complete.mockResolvedValueOnce({
      text: truncated,
      raw: { stopReason: 'max_tokens' },
    });
    const partial = session('https://store.example.com/catalog');
    await h.service.runScan(partial);
    expect(partial.status).toBe('ready');
    expect(partial.candidates.map((c) => c.name)).toEqual([
      products[0].name,
      products[1].name,
    ]);
  });
});
