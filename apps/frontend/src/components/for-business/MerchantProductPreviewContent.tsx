import {
  Box,
  Container,
  Grid,
  Skeleton,
  Typography,
  alpha,
} from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ProductPreviewCard,
  type ProductPreviewCardItem,
} from '../home/BrowseProductsPreviewSection';
import { HOME_ACCENTS } from '../home/homeTheme';
import { useApiClient } from '../../hooks/useApiClient';
import { useCatalogGeoParams } from '../../hooks/useCatalogGeoParams';
import SectionCTA from './SectionCTA';

type PreviewItem = ProductPreviewCardItem & { client_price?: number | null };

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { items: PreviewItem[]; expires: number }>();
const inflight = new Map<string, Promise<PreviewItem[]>>();

export function resetMerchantPreviewCache() {
  cache.clear();
  inflight.clear();
}

function readCache(key: string): PreviewItem[] | null {
  const entry = cache.get(key);
  return entry && entry.expires > Date.now() ? entry.items : null;
}

/** Only render items that carry the buyer price; never show a merchant's net price. */
export function sanitizePreviewItems(raw: unknown): PreviewItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item: PreviewItem) => {
      const buyer = item?.client_price;
      return (
        item?.id &&
        typeof buyer === 'number' &&
        Number.isFinite(buyer) &&
        buyer > 0 &&
        Boolean(item.item?.item_images?.[0]?.image_url)
      );
    })
    .slice(0, 8)
    .map((item: PreviewItem) => ({
      ...item,
      selling_price: item.client_price as number,
    }));
}

const MerchantProductPreviewContent: React.FC = () => {
  const { t } = useTranslation();
  const api = useApiClient();
  const geo = useCatalogGeoParams();
  const country = geo.country_code ?? '';
  const [state, setState] = useState<{
    key: string;
    items: PreviewItem[];
    loading: boolean;
  }>(() => {
    const cached = readCache(country);
    return { key: country, items: cached ?? [], loading: !cached };
  });

  useEffect(() => {
    if (!geo.ready) return;
    let active = true;
    const cached = readCache(country);
    if (cached) {
      setState({ key: country, items: cached, loading: false });
      return;
    }
    setState((prev) =>
      prev.key === country && prev.loading
        ? prev
        : { key: country, items: [], loading: true }
    );
    let request = inflight.get(country);
    if (!request) {
      request = api
        .get<{ success: boolean; data: { items: unknown } }>(
          '/merchant-preview/items',
          {
            params: country ? { country_code: country } : {},
          }
        )
        .then(({ data }) => {
          if (!data?.success) throw new Error('Failed to load product preview');
          const items = sanitizePreviewItems(data.data?.items);
          cache.set(country, { items, expires: Date.now() + CACHE_TTL_MS });
          return items;
        })
        .finally(() => {
          inflight.delete(country);
        });
      inflight.set(country, request);
    }
    request
      .then((items) => {
        if (active) setState({ key: country, items, loading: false });
      })
      .catch(() => {
        if (active) setState({ key: country, items: [], loading: false });
      });
    return () => {
      active = false;
    };
  }, [api, country, geo.ready]);

  const loading = !geo.ready || state.key !== country || state.loading;
  if (!loading && state.items.length === 0) return null;

  return (
    <Box
      component="section"
      id="product-preview"
      aria-labelledby="product-preview-title"
      sx={{ py: { xs: 7, md: 12 }, bgcolor: alpha(HOME_ACCENTS.primary, 0.02) }}
    >
      <Container maxWidth="xl">
        <Box sx={{ textAlign: 'center', mb: { xs: 4, md: 6 } }}>
          <Typography
            component="h2"
            id="product-preview-title"
            sx={{
              fontSize: { xs: '1.75rem', md: '2.5rem' },
              fontWeight: 800,
              letterSpacing: '-0.025em',
              lineHeight: 1.15,
              mb: 1.5,
              color: 'text.primary',
            }}
          >
            {t(
              'forBusiness.productPreview.title',
              'See how your products will look'
            )}
          </Typography>
          <Typography
            variant="body1"
            sx={{
              color: 'text.secondary',
              maxWidth: 600,
              mx: 'auto',
              lineHeight: 1.65,
            }}
          >
            {t(
              'forBusiness.productPreview.subtitle',
              'Here are examples of products on Rendasua, just as shoppers see them. Give your own products more visibility by adding them to your online store.'
            )}
          </Typography>
        </Box>

        {loading ? (
          <Grid
            container
            spacing={{ xs: 1, sm: 2 }}
            aria-busy="true"
            data-testid="product-preview-loading"
          >
            {Array.from({ length: 8 }).map((_, i) => (
              <Grid key={i} size={{ xs: 6, sm: 4, md: 3 }}>
                <Skeleton
                  variant="rounded"
                  height={250}
                  sx={{ borderRadius: 2 }}
                />
              </Grid>
            ))}
          </Grid>
        ) : (
          <Grid container spacing={{ xs: 1, sm: 2 }}>
            {state.items.map((item) => (
              <Grid key={item.id} size={{ xs: 6, sm: 4, md: 3 }}>
                <ProductPreviewCard item={item} lazyImage showFullImage />
              </Grid>
            ))}
          </Grid>
        )}

        <SectionCTA
          primaryLabel={t(
            'forBusiness.cta.primary',
            'Create my store for free'
          )}
          ctaLocation="product_preview"
        />
      </Container>
    </Box>
  );
};

export default MerchantProductPreviewContent;
