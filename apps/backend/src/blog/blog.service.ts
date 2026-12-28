import { Injectable, Logger } from '@nestjs/common';
import { sanitizeArticleHtml, escapeXml } from './blog-html';
import { blogApiKey, buildHeyCatchUrl, fetchHeyCatch } from './blog-fetch';
import {
  BlogArticle,
  BlogArticleSummary,
  BlogListResponse,
  HeyCatchArticlePayload,
  HeyCatchListPayload,
} from './blog.types';

const CACHE_TTL_MS = 120_000;
const PAGE_SIZE = 50;
const PUBLIC_ORIGIN = 'https://rendasua.com';

interface CacheEntry<T> {
  at: number;
  value: T;
}

@Injectable()
export class BlogService {
  private readonly logger = new Logger(BlogService.name);
  private listCache: CacheEntry<BlogArticleSummary[]> | null = null;
  private readonly articleCache = new Map<string, CacheEntry<BlogArticle | null>>();

  async listArticles(limit?: number, offset = 0): Promise<BlogListResponse> {
    const articles = await this.loadAllArticles();
    const size = this.clampLimit(limit, articles.length);
    return {
      articles: articles.slice(offset, offset + size),
      total: articles.length,
      limit: size,
      offset,
    };
  }

  async getArticle(slug: string): Promise<BlogArticle | null> {
    const key = slug.trim();
    if (!this.isSafeSlug(key)) return null;
    const cached = this.articleCache.get(key);
    if (cached && this.isFresh(cached.at)) return cached.value;
    const article = await this.fetchArticle(key);
    if (article !== undefined) {
      this.articleCache.set(key, { at: Date.now(), value: article });
      return article;
    }
    return cached?.value ?? null;
  }

  async buildSitemapXml(): Promise<string> {
    const articles = await this.loadAllArticles();
    const urls = [
      this.sitemapUrl(`${PUBLIC_ORIGIN}/blog`, new Date().toISOString().slice(0, 10)),
      ...articles.map((article) =>
        this.sitemapUrl(
          `${PUBLIC_ORIGIN}/blog/${encodeURIComponent(article.slug)}`,
          article.updated || article.published
        )
      ),
    ];
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  }

  private clampLimit(limit: number | undefined, total: number): number {
    if (!limit || limit < 1) return total;
    return Math.min(limit, PAGE_SIZE);
  }

  private isSafeSlug(slug: string): boolean {
    return /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,180}$/.test(slug);
  }

  private isFresh(at: number): boolean {
    return Date.now() - at < CACHE_TTL_MS;
  }

  private async loadAllArticles(): Promise<BlogArticleSummary[]> {
    if (this.listCache && this.isFresh(this.listCache.at)) {
      return this.listCache.value;
    }
    const articles = await this.fetchAllArticles();
    if (articles) {
      this.listCache = { at: Date.now(), value: articles };
      return articles;
    }
    return this.listCache?.value ?? [];
  }

  private async fetchAllArticles(): Promise<BlogArticleSummary[] | null> {
    if (!blogApiKey()) return [];
    const collected: BlogArticleSummary[] = [];
    let offset = 0;
    let total = 0;
    do {
      const page = await this.fetchListPage(offset);
      if (!page) return null;
      collected.push(...page.articles);
      total = page.total;
      offset += PAGE_SIZE;
    } while (collected.length < total && offset < total + PAGE_SIZE);
    return collected;
  }

  private async fetchListPage(
    offset: number
  ): Promise<{ articles: BlogArticleSummary[]; total: number } | null> {
    try {
      const url = buildHeyCatchUrl('/articles', {
        limit: String(PAGE_SIZE),
        offset: String(offset),
      });
      const response = await fetchHeyCatch(url);
      if (response.status === 401 || response.status === 403) return { articles: [], total: 0 };
      if (!response.ok) return null;
      const body = (await response.json()) as HeyCatchListPayload;
      return {
        articles: Array.isArray(body.articles) ? body.articles.map(this.toSummary) : [],
        total: Number(body.total) || 0,
      };
    } catch (error: any) {
      this.logger.warn(`Blog list fetch failed: ${error.message || 'unknown error'}`);
      return null;
    }
  }

  private toSummary(article: BlogArticleSummary): BlogArticleSummary {
    return {
      id: String(article.id || ''),
      slug: String(article.slug || ''),
      title: String(article.title || ''),
      meta_description: String(article.meta_description || ''),
      published: String(article.published || ''),
      updated: String(article.updated || ''),
      read_time: Number(article.read_time) || 0,
      keywords: Array.isArray(article.keywords) ? article.keywords.map(String) : [],
      featured_image: String(article.featured_image || ''),
      language: String(article.language || 'en'),
      published_at: String(article.published_at || ''),
      updated_at: String(article.updated_at || ''),
      hero_image_url: String(article.hero_image_url || ''),
    };
  }

  private async fetchArticle(slug: string): Promise<BlogArticle | null | undefined> {
    if (!blogApiKey()) return null;
    try {
      const url = buildHeyCatchUrl(`/articles/${encodeURIComponent(slug)}`, {});
      const response = await fetchHeyCatch(url);
      if (response.status === 404 || response.status === 401 || response.status === 403) {
        return null;
      }
      if (!response.ok) return undefined;
      const body = (await response.json()) as HeyCatchArticlePayload;
      if (!body.article) return null;
      return this.toArticle(body.article);
    } catch (error: any) {
      this.logger.warn(`Blog article fetch failed: ${error.message || 'unknown error'}`);
      return undefined;
    }
  }

  private toArticle(article: BlogArticle): BlogArticle {
    const jsonLd =
      article.jsonLd && typeof article.jsonLd === 'object' && !Array.isArray(article.jsonLd)
        ? article.jsonLd
        : null;
    return {
      ...this.toSummary(article),
      content_html: sanitizeArticleHtml(article.content_html || ''),
      jsonLd,
    };
  }

  private sitemapUrl(loc: string, lastmod: string): string {
    const day = (lastmod || '').slice(0, 10);
    const last = day ? `\n    <lastmod>${escapeXml(day)}</lastmod>` : '';
    return `  <url>\n    <loc>${escapeXml(loc)}</loc>${last}\n  </url>`;
  }
}
