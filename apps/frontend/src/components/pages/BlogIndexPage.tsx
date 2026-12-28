import {
  Box,
  CircularProgress,
  Container,
  Link,
  Pagination,
  Paper,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { useBlogList, BlogArticleSummary } from '../../hooks/useBlog';
import { useTrackPageView } from '../../hooks/useTrackPageView';
import { SEOHead } from '../seo';

const PAGE_SIZE = 20;
const CANONICAL = 'https://rendasua.com/blog';

function formatPublished(value: string, language: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(language, { year: 'numeric', month: 'long', day: 'numeric' });
}

function BlogIndexRow({ article, language }: { article: BlogArticleSummary; language: string }) {
  const { t } = useTranslation();
  return (
    <Box component="article" sx={{ py: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
      <Link
        component={RouterLink}
        to={`/blog/${article.slug}`}
        underline="hover"
        color="inherit"
        variant="h6"
        sx={{ fontWeight: 700 }}
      >
        {article.title}
      </Link>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {formatPublished(article.published, language)}
        {' · '}
        {t('blog.readTime', '{{count}} min read', { count: article.read_time })}
      </Typography>
    </Box>
  );
}

const BlogIndexPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const [params, setParams] = useSearchParams();
  const { articles, total, loading } = useBlogList();
  useTrackPageView('/blog', t('blog.title', 'Blog'));

  const pageCount = Math.max(1, Math.ceil(articles.length / PAGE_SIZE));
  const page = Math.min(pageCount, Math.max(1, Number(params.get('page')) || 1));
  const visible = useMemo(
    () => articles.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [articles, page]
  );

  return (
    <Container maxWidth="md" sx={{ py: 2 }}>
      <SEOHead
        title={t('blog.seo.title', 'Blog — Rendasua')}
        description={t(
          'blog.seo.description',
          'Guides and updates from Rendasua on local shopping, rentals, delivery, and selling.'
        )}
        canonical={page > 1 ? `${CANONICAL}?page=${page}` : CANONICAL}
      />
      <Paper elevation={0} sx={{ p: { xs: 2.5, md: 4 }, borderRadius: 2, bgcolor: theme.palette.background.paper }}>
        <Typography variant="h3" component="h1" sx={{ fontWeight: 600, color: 'primary.main', mb: 3 }}>
          {t('blog.title', 'Blog')}
        </Typography>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress aria-label={t('common.loading', 'Loading...')} />
          </Box>
        ) : total === 0 ? (
          <Typography color="text.secondary">{t('blog.empty', 'No articles yet')}</Typography>
        ) : (
          <Stack>
            {visible.map((article) => (
              <BlogIndexRow key={article.slug} article={article} language={i18n.language} />
            ))}
          </Stack>
        )}
        {pageCount > 1 ? (
          <Pagination
            sx={{ mt: 3 }}
            page={page}
            count={pageCount}
            onChange={(_event, next) => setParams(next === 1 ? {} : { page: String(next) })}
          />
        ) : null}
      </Paper>
    </Container>
  );
};

export default BlogIndexPage;
