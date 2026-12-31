import { useEffect, useState } from 'react';
import { environment } from '../config/environment';

export interface BlogArticleSummary {
  id: string;
  slug: string;
  title: string;
  meta_description: string;
  published: string;
  updated: string;
  read_time: number;
  language: string;
  published_at: string;
  updated_at: string;
}

export interface BlogArticle extends BlogArticleSummary {
  content_html: string;
  jsonLd: Record<string, unknown> | null;
}

interface BlogListData {
  articles: BlogArticleSummary[];
  total: number;
}

async function readJson<T>(path: string): Promise<T> {
  const response = await fetch(`${environment.apiUrl}${path}`);
  if (response.status === 404) {
    throw Object.assign(new Error('not_found'), { status: 404 });
  }
  if (!response.ok) {
    throw new Error('blog_unavailable');
  }
  return response.json() as Promise<T>;
}

export function useBlogList() {
  const [articles, setArticles] = useState<BlogArticleSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    readJson<{ data: BlogListData }>('/blog/articles')
      .then((body) => {
        if (cancelled) return;
        setArticles(body.data.articles || []);
        setTotal(body.data.total || 0);
      })
      .catch(() => {
        if (!cancelled) {
          setArticles([]);
          setTotal(0);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { articles, total, loading };
}

const BLOG_AVAILABILITY_TTL_MS = 5 * 60_000;
let blogAvailability: { at: number; request: Promise<boolean>; value?: boolean } | null = null;

function fetchBlogAvailability(): Promise<boolean> {
  if (blogAvailability && Date.now() - blogAvailability.at < BLOG_AVAILABILITY_TTL_MS) {
    return blogAvailability.request;
  }
  const entry: NonNullable<typeof blogAvailability> = {
    at: Date.now(),
    request: Promise.resolve(false),
  };
  entry.request = readJson<{ data: BlogListData }>('/blog/articles?limit=1')
    .then((body) => {
      entry.value = (body.data.total || 0) > 0;
      entry.at = Date.now();
      return entry.value;
    })
    .catch((error) => {
      if (blogAvailability === entry) blogAvailability = null;
      throw error;
    });
  blogAvailability = entry;
  return entry.request;
}

/** Test helper: forget the shared blog availability response. */
export function __resetBlogAvailabilityCache(): void {
  blogAvailability = null;
}

/** Header and footer share one request to decide whether to show the blog link. */
export function useBlogHasArticles() {
  const [hasArticles, setHasArticles] = useState(() => blogAvailability?.value ?? false);

  useEffect(() => {
    let cancelled = false;
    fetchBlogAvailability()
      .then((value) => {
        if (!cancelled) setHasArticles(value);
      })
      .catch(() => {
        if (!cancelled) setHasArticles(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return hasArticles;
}

export function useBlogArticle(slug: string | undefined) {
  const [article, setArticle] = useState<BlogArticle | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    readJson<{ data: { article: BlogArticle } }>(
      `/blog/articles/${encodeURIComponent(slug)}`
    )
      .then((body) => {
        if (!cancelled) setArticle(body.data.article);
      })
      .catch((error: { status?: number }) => {
        if (cancelled) return;
        setArticle(null);
        setNotFound(error.status === 404);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  return { article, loading, notFound };
}
