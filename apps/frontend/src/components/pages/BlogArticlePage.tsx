import { Box, CircularProgress, Container, Paper, Typography, useTheme } from '@mui/material';
import React, { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { useBlogArticle } from '../../hooks/useBlog';
import { useTrackPageView } from '../../hooks/useTrackPageView';
import { isRtlLanguage, withCanonicalJsonLd } from '../../utils/blogContent';
import { BlogArticleBody } from '../blog/BlogArticleBody';
import { SEOHead } from '../seo';
import NotFoundPage from './NotFoundPage';

function formatPublished(value: string, language: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(language, { year: 'numeric', month: 'long', day: 'numeric' });
}

const BlogArticlePage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { article, loading, notFound } = useBlogArticle(slug);
  const canonical = `https://rendasua.com/blog/${slug || ''}`;
  useTrackPageView(`/blog/${slug || ''}`, article?.title || t('blog.title', 'Blog'));

  const jsonLd = useMemo(
    () => withCanonicalJsonLd(article?.jsonLd || null, canonical),
    [article, canonical]
  );

  useEffect(() => {
    if (!article?.language) return;
    const previousLang = document.documentElement.lang;
    const previousDir = document.documentElement.dir;
    document.documentElement.lang = article.language;
    if (isRtlLanguage(article.language)) document.documentElement.dir = 'rtl';
    return () => {
      document.documentElement.lang = previousLang;
      document.documentElement.dir = previousDir;
    };
  }, [article]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress aria-label={t('common.loading', 'Loading...')} />
      </Box>
    );
  }
  if (notFound || !article) return <NotFoundPage />;

  return (
    <Container maxWidth="md" sx={{ py: 2 }}>
      <SEOHead
        title={article.title}
        description={article.meta_description}
        canonical={canonical}
        type="article"
        structuredData={jsonLd || undefined}
      />
      <Paper
        elevation={0}
        sx={{ p: { xs: 2.5, md: 4 }, borderRadius: 2, bgcolor: theme.palette.background.paper }}
        lang={article.language}
        dir={isRtlLanguage(article.language) ? 'rtl' : undefined}
      >
        <Typography variant="h3" component="h1" sx={{ fontWeight: 600, color: 'primary.main' }}>
          {article.title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          {formatPublished(article.published, i18n.language)}
          {' · '}
          {t('blog.readTime', '{{count}} min read', { count: article.read_time })}
        </Typography>
        <BlogArticleBody html={article.content_html} />
      </Paper>
    </Container>
  );
};

export default BlogArticlePage;
