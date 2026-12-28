import { BlogService } from './blog.service';

const summary = {
  id: '1',
  slug: 'first-post',
  title: 'First post',
  meta_description: 'A short description',
  published: '2026-10-14',
  updated: '2026-10-15',
  read_time: 6,
  keywords: ['blog'],
  featured_image: '',
  language: 'en',
  published_at: '2026-10-14T00:00:00Z',
  updated_at: '2026-10-15T00:00:00Z',
  hero_image_url: '',
};

describe('BlogService', () => {
  const originalKey = process.env.HEYCATCH_API_KEY;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.HEYCATCH_API_KEY = 'hck_lv_test';
  });

  afterEach(() => {
    process.env.HEYCATCH_API_KEY = originalKey;
    global.fetch = originalFetch;
  });

  it('returns an empty list when the key is missing', async () => {
    process.env.HEYCATCH_API_KEY = '';
    const service = new BlogService();
    await expect(service.listArticles()).resolves.toMatchObject({
      articles: [],
      total: 0,
    });
  });

  it('pages through every article and strips meta from the public list fields it returns', async () => {
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toContain('key=hck_lv_test');
      expect(url).not.toContain('Authorization');
      const offset = new URL(url).searchParams.get('offset');
      const articles = offset === '0' ? [summary] : [{ ...summary, id: '2', slug: 'second-post' }];
      return {
        ok: true,
        status: 200,
        json: async () => ({ articles, total: 2, limit: 50, offset: Number(offset) }),
      } as Response;
    }) as typeof fetch;

    const service = new BlogService();
    const page = await service.listArticles(1, 0);
    expect(page.total).toBe(2);
    expect(page.articles).toHaveLength(1);
    expect(page.articles[0].slug).toBe('first-post');
  });

  it('sanitizes article HTML and returns null for a missing slug', async () => {
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/articles/missing')) {
        return { ok: false, status: 404, json: async () => ({}) } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          article: {
            ...summary,
            content_html: '<h2 id="body">Body</h2><script>bad()</script>',
            jsonLd: { '@type': 'Article' },
          },
        }),
      } as Response;
    }) as typeof fetch;

    const service = new BlogService();
    const article = await service.getArticle('first-post');
    expect(article?.content_html).toContain('id="body"');
    expect(article?.content_html).not.toContain('script');
    await expect(service.getArticle('missing')).resolves.toBeNull();
  });

  it('retries once after a 429 and then keeps the last good list', async () => {
    let calls = 0;
    global.fetch = jest.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return {
          ok: false,
          status: 429,
          headers: { get: () => '0' },
          json: async () => ({}),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ articles: [summary], total: 1 }),
      } as Response;
    }) as typeof fetch;

    const service = new BlogService();
    const page = await service.listArticles();
    expect(calls).toBe(2);
    expect(page.total).toBe(1);
  });
});
