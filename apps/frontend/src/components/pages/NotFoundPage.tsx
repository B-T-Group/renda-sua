import { Button, Container, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { SEOHead } from '../seo';

const NotFoundPage: React.FC = () => {
  const { t } = useTranslation();

  return (
    <Container maxWidth="sm" sx={{ py: { xs: 8, md: 12 }, textAlign: 'center' }}>
      <SEOHead
        title={t('notFound.seoTitle', 'Page not found — Rendasua')}
        description={t(
          'notFound.seoDescription',
          'The page you requested could not be found on Rendasua. Browse local items, rentals, pricing, or contact support.'
        )}
        noindex
      />
      <Typography variant="overline" color="primary.main" fontWeight={700} sx={{ letterSpacing: '0.12em' }}>
        404
      </Typography>
      <Typography component="h1" variant="h3" fontWeight={800} sx={{ mt: 1, mb: 2 }}>
        {t('notFound.title', 'Page not found')}
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        {t(
          'notFound.description',
          'That link does not match a page on Rendasua. Use the links below to browse local items, rentals, or pricing.'
        )}
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="center">
        <Button component={RouterLink} to="/" variant="contained" sx={{ fontWeight: 700 }}>
          {t('notFound.goHome', 'Go to homepage')}
        </Button>
        <Button component={RouterLink} to="/items" variant="outlined">
          {t('home.hero.browseItems', 'Browse Items')}
        </Button>
        <Button component={RouterLink} to="/pricing" variant="outlined">
          {t('nav.pricing', 'Pricing')}
        </Button>
      </Stack>
    </Container>
  );
};

export default NotFoundPage;
