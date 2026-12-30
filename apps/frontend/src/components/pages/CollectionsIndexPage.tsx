import { Box, CircularProgress, Container, TextField, Typography } from '@mui/material';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  CollectionBrowseCard,
  FeaturedCollectionsRow,
} from '../common/FeaturedCollectionsRow';
import { useCollections } from '../../hooks/useCollections';
import { usePublicBrowserGeo } from '../../hooks/usePublicBrowserGeo';
import SEOHead from '../seo/SEOHead';
import { MarketSelector } from '../market/MarketSelector';

const CollectionsIndexPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const browserGeo = usePublicBrowserGeo(true);
  const [search, setSearch] = useState('');
  const { collections, loading } = useCollections({
    search,
    anonymousOrigin: browserGeo,
  });

  const sorted = useMemo(
    () => [...collections].sort((a, b) => a.sort_order - b.sort_order),
    [collections]
  );

  const onCollectionClick = (slug: string) => navigate(`/collections/${slug}`);

  return (
    <Container maxWidth="lg" sx={{ mt: 3, mb: 4, px: { xs: 1, sm: 2 } }}>
      <SEOHead
        title={t('collections.seo.title', 'Curated Local Product Collections — Rendasua')}
        description={t(
          'collections.indexDescription',
          'Explore curated local product collections from verified shops and restaurants on Rendasua, with fast tracked delivery to your door.'
        )}
        canonical="https://app.rendasua.com/collections"
        structuredData={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: t('collections.seo.title', 'Curated Local Product Collections — Rendasua'),
          url: 'https://app.rendasua.com/collections',
        }}
      />
      <Typography variant="h4" component="h1" fontWeight={800} gutterBottom>
        {t('collections.indexTitle', 'Collections')}
      </Typography>
      <Box sx={{ mb: 2 }}>
        <MarketSelector catalogContext="inventory" />
      </Box>
      <TextField
        fullWidth
        size="small"
        placeholder={t('collections.searchPlaceholder', 'Search collections')}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        sx={{ mb: 3, maxWidth: 480 }}
      />
      {loading ? (
        <CircularProgress size={24} />
      ) : sorted.length === 0 ? (
        <Typography color="text.secondary">
          {t('common.noResults', 'No results found')}
        </Typography>
      ) : (
        <>
          <Box sx={{ display: { xs: 'block', md: 'none' } }}>
            <FeaturedCollectionsRow
              collections={sorted}
              showTitle={false}
              onCollectionClick={onCollectionClick}
            />
          </Box>
          <Box
            sx={{
              display: { xs: 'none', md: 'flex' },
              flexWrap: 'wrap',
              gap: 2,
            }}
          >
            {sorted.map((collection) => (
              <CollectionBrowseCard
                key={collection.id}
                collection={collection}
                onClick={onCollectionClick}
              />
            ))}
          </Box>
        </>
      )}
    </Container>
  );
};

export default CollectionsIndexPage;
