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

export function useBlogHasArticles() {
  const [hasArticles, setHasArticles] = useState(false);

  useEffect(() => {
    let cancelled = false;
    readJson<{ data: BlogListData }>('/blog/articles?limit=1')
      .then((body) => {
        if (!cancelled) setHasArticles((body.data.total || 0) > 0);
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
