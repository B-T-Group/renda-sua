import { useSessionAuth } from '../../contexts/SessionAuthContext';
import {
  Alert,
  Box,
  Container,
  Pagination,
  Paper,
  Typography,
} from '@mui/material';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCart } from '../../contexts/CartContext';
import type { CartItem } from '../../contexts/CartContext';
import { InventoryItem, useInventoryItems } from '../../hooks/useInventoryItems';
import { useTrackItemView } from '../../hooks/useTrackItemView';
import { useMetaAddToCartTrack } from '../../hooks/useMetaAddToCartTrack';
import { useCatalogVariantFlow } from '../../hooks/useCatalogVariantFlow';
import {
  metaPixelContentCategoryFromItem,
  metaPixelGoogleProductCategoryFromItem,
} from '../../utils/metaPixelContentCategory';
import { useLoginMethodDialog } from '../../hooks/useLoginMethodDialog';
import CatalogVariantPickerDialog from '../common/CatalogVariantPickerDialog';
import DashboardItemCard from '../common/DashboardItemCard';
import SEOHead from '../seo/SEOHead';
import { formatMoney } from '../../utils/money';

const DealsPage: React.FC = () => {
  const { t } = useTranslation();
  const { isAuthenticated } = useSessionAuth();
  const { openLoginDialog, loginMethodDialog } = useLoginMethodDialog();
  const { addToCart } = useCart();

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 12;

  const { inventoryItems, loading, error } = useInventoryItems({
    page: 1,
    limit: 1000,
    is_active: true,
  });

  const dealItems = useMemo(
    () =>
      inventoryItems
        .filter(
          (item) =>
            item.hasActiveDeal &&
            typeof item.original_price === 'number' &&
            typeof item.discounted_price === 'number' &&
            item.original_price > 0
        )
        .slice()
        .sort((a, b) => {
          const aPct =
            ((a.original_price! - a.discounted_price!) / a.original_price!) *
            100;
          const bPct =
            ((b.original_price! - b.discounted_price!) / b.original_price!) *
            100;
          return bPct - aPct;
        }),
    [inventoryItems]
  );

  const { trackView } = useTrackItemView(null);
  const trackAddToCart = useMetaAddToCartTrack();

  const handleLogin = () => {
    openLoginDialog();
  };

  const onCartBuilt = useCallback(
    (cartItem: CartItem, item: InventoryItem) => {
      const unitPrice = cartItem.itemData.price;
      const contentCategory = metaPixelContentCategoryFromItem(item.item);
      const googleCategory = metaPixelGoogleProductCategoryFromItem(item.item);

      trackAddToCart({
        content_type: 'product',
        content_ids: [item.id],
        contents: [{ id: item.id, quantity: 1, item_price: unitPrice }],
        value: unitPrice,
        currency: item.item.currency || 'USD',
        content_name: item.item.name,
        ...(contentCategory && { content_category: contentCategory }),
        ...(googleCategory && { google_product_category: googleCategory }),
      });

      addToCart({
        ...cartItem,
        itemData: {
          ...cartItem.itemData,
          ...(contentCategory && { contentCategory }),
          ...(googleCategory && { googleProductCategory: googleCategory }),
        },
      });
    },
    [addToCart, trackAddToCart]
  );

  const variantFlow = useCatalogVariantFlow({
    onCartBuilt,
    requireAuth: (run) => {
      if (!isAuthenticated) {
        handleLogin();
        return false;
      }
      void run();
      return true;
    },
  });

  const handleOrderClick = (
    item: InventoryItem,
    selectionId?: string | null
  ) => {
    trackView(item.id);
    variantFlow.requestOrder(item, selectionId);
  };

  const handleAddToCart = (
    item: InventoryItem,
    selectionId?: string | null
  ) => {
    trackView(item.id);
    variantFlow.requestAddToCart(item, selectionId);
  };

  const formatCurrency = (amount: number, currency = 'USD') => {
    return formatMoney(amount, currency);
  };

  const totalPages = Math.ceil(dealItems.length / itemsPerPage) || 1;
  const paginatedItems = dealItems.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const handlePageChange = (_: React.ChangeEvent<unknown>, value: number) => {
    setCurrentPage(value);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <Container
      maxWidth="lg"
      sx={{ mt: 4, mb: 4, px: { xs: 0, sm: 2 } }}
    >
      <SEOHead
        title={t('seo.deals.title', 'Local Deals & Discounts Near You — Rendasua')}
        description={t(
          'seo.deals.description',
          'Shop discounted products and limited-time deals from verified local businesses on Rendasua with live tracked delivery.'
        )}
        keywords={t('seo.deals.keywords', 'deals, discounts, local offers, Rendasua')}
        canonical="https://app.rendasua.com/deals"
        structuredData={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: t('seo.deals.title', 'Local Deals & Discounts Near You — Rendasua'),
          url: 'https://app.rendasua.com/deals',
        }}
      />

      <Box sx={{ mb: 4 }}>
        <Typography
          variant="h4"
          component="h1"
          gutterBottom
          sx={{
            mb: 1,
            fontSize: { xs: '1.75rem', sm: '2.125rem' },
          }}
        >
          {t('public.deals.title', 'Current Deals')}
        </Typography>
        <Typography
          variant="body1"
          color="text.secondary"
          sx={{ fontSize: { xs: '0.875rem', sm: '1rem' } }}
        >
          {t(
            'public.deals.subtitle',
            'Browse all items with active deals and special prices.'
          )}
        </Typography>
      </Box>

      <Paper sx={{ p: { xs: 2, sm: 3 } }}>
        {loading && (
          <Typography variant="body1">
            {t('common.loading', 'Loading...')}
          </Typography>
        )}
        {error && !loading && (
          <Alert severity="error">
            {t('common.errorLoadingData', 'Failed to load data')}
          </Alert>
        )}
        {!loading && !error && dealItems.length === 0 && (
          <Typography variant="body1">
            {t('public.deals.none', 'There are no active deals at the moment.')}
          </Typography>
        )}

        {!loading && !error && dealItems.length > 0 && (
          <>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: '1fr',
                  sm: 'repeat(2, 1fr)',
                  md: 'repeat(3, 1fr)',
                  lg: 'repeat(4, 1fr)',
                },
                gap: 3,
              }}
            >
              {paginatedItems.map((inventoryItem) => (
                <DashboardItemCard
                  key={inventoryItem.id}
                  item={inventoryItem}
                  viewsCount={inventoryItem.viewsCount}
                  formatCurrency={formatCurrency}
                  onOrderClick={handleOrderClick}
                  onAddToCart={handleAddToCart}
                  isPublicView={!isAuthenticated}
                  canOrder={isAuthenticated}
                  showCartButtons={isAuthenticated}
                  loginButtonText={t(
                    'public.items.login',
                    'Sign In to Order'
                  )}
                  orderButtonText={t('common.orderNow', 'Order Now')}
                  addToCartButtonText={t('cart.addToCart', 'Add to Cart')}
                  buyNowButtonText={t('cart.buyNow', 'Buy Now')}
                />
              ))}
            </Box>

            {totalPages > 1 && (
              <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
                <Pagination
                  count={totalPages}
                  page={currentPage}
                  onChange={handlePageChange}
                  color="primary"
                />
              </Box>
            )}
          </>
        )}
      </Paper>
      {loginMethodDialog}
      <CatalogVariantPickerDialog
        open={variantFlow.pickerOpen}
        item={variantFlow.pickerItem}
        onClose={variantFlow.closePicker}
        onConfirm={variantFlow.onPickerConfirm}
        confirmLabel={variantFlow.confirmLabel}
        formatCurrency={formatCurrency}
      />
    </Container>
  );
};

export default DealsPage;

