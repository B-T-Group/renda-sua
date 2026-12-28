export interface BlogArticleSummary {
  id: string;
  slug: string;
  title: string;
  meta_description: string;
  published: string;
  updated: string;
  read_time: number;
  keywords: string[];
  featured_image: string;
  language: string;
  published_at: string;
  updated_at: string;
  hero_image_url: string;
}

export interface BlogArticle extends BlogArticleSummary {
  content_html: string;
  jsonLd: Record<string, unknown> | null;
}

export interface BlogListResponse {
  articles: BlogArticleSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface HeyCatchListPayload {
  articles?: BlogArticleSummary[];
  total?: number;
  limit?: number;
  offset?: number;
}

export interface HeyCatchArticlePayload {
  article?: BlogArticle & { content_markdown?: string };
}
