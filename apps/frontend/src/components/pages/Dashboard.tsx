import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { Assignment, Inventory } from '@mui/icons-material';
import {
  Alert,
  Box,
  CircularProgress,
  Container,
  Paper,
  Typography,
} from '@mui/material';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCart } from '../../contexts/CartContext';
import type { CartItem } from '../../contexts/CartContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import {
  useBackendOrders,
  useDeliveryFees,
  useInventoryItems,
  useOrders,
} from '../../hooks';
import { useDistanceMatrix } from '../../hooks/useDistanceMatrix';
import { InventoryItem } from '../../hooks/useInventoryItems';
import { useTrackItemView } from '../../hooks/useTrackItemView';
import { useMetaAddToCartTrack } from '../../hooks/useMetaAddToCartTrack';
import { useCatalogVariantFlow } from '../../hooks/useCatalogVariantFlow';
import {
  metaPixelContentCategoryFromItem,
  metaPixelGoogleProductCategoryFromItem,
} from '../../utils/metaPixelContentCategory';
import AddressAlert from '../common/AddressAlert';
import CatalogVariantPickerDialog from '../common/CatalogVariantPickerDialog';
import DashboardItemCard from '../common/DashboardItemCard';
import ItemsFilter from '../common/ItemsFilter';
import OrderActionCard from '../common/OrderActionCard';
import StatusBadge from '../common/StatusBadge';
import OrderConfirmationModal from '../dialogs/OrderConfirmationModal';
import { formatMoney, isFcfaCurrency } from '../../utils/money';

const Dashboard: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useSessionAuth();
  const { profile } = useUserProfileContext();
  const { addToCart } = useCart();
  const {
    inventoryItems,
    loading: inventoryLoading,
    error: inventoryError,
  } = useInventoryItems();
  const { orders, refreshOrders } = useOrders();
  const { loading: deliveryFeesLoading, error: deliveryFeesError } =
    useDeliveryFees();
  const { error: orderError } = useBackendOrders();

  const [confirmationModalOpen, setConfirmationModalOpen] = useState(false);
  const [filteredItems, setFilteredItems] = useState<InventoryItem[]>([]);

  const { trackView } = useTrackItemView(null);
  const trackAddToCart = useMetaAddToCartTrack();

  // Aggregate unique destination address IDs from inventoryItems
  const destinationAddressIds = React.useMemo(() => {
    return Array.from(
      new Set(
        (inventoryItems || [])
          .map((item) => item.business_location?.address?.id)
          .filter(Boolean)
      )
    );
  }, [inventoryItems]);

  const {
    data: distanceData,
    loading: distanceLoading,
    error: distanceError,
    fetchDistanceMatrix,
  } = useDistanceMatrix();

  React.useEffect(() => {
    if (destinationAddressIds.length > 0) {
      fetchDistanceMatrix({ destination_address_ids: destinationAddressIds });
    }
  }, [destinationAddressIds, fetchDistanceMatrix]);

  // Initialize filtered items when inventory items change
  React.useEffect(() => {
    // TODO: When order history is available, prioritize delivered items
    // For now, sort items alphabetically by name
    const sortedItems = [...inventoryItems].sort((a, b) =>
      (a.item?.name || '').localeCompare(b.item?.name || '')
    );
    setFilteredItems(sortedItems);
  }, [inventoryItems]);

  // Filter orders that require action based on user type and status
  const ordersRequiringAction = React.useMemo(() => {
    if (!orders || !profile?.user_type_id) return [];

    const userType = profile.user_type_id;

    return orders.filter((order) => {
      const status = order.current_status;

      switch (userType) {
        case 'business':
          return ['pending', 'preparing', 'delivered'].includes(status);
        case 'client':
          return ['delivered'].includes(status);
        case 'agent':
          return (
            (status === 'ready_for_pickup' && !order.assigned_agent_id) ||
            ['picked_up', 'in_transit'].includes(status)
          );
        default:
          return false;
      }
    });
  }, [orders, profile?.user_type_id]);

  // Helper to get distance/duration for an item
  const getItemDistanceInfo = (item: InventoryItem) => {
    if (!distanceData || !item.business_location?.address?.id) return null;
    const idx = distanceData.destination_ids.indexOf(
      item.business_location.address.id
    );
    if (idx === -1 || !distanceData.rows[0]?.elements[idx]) return null;
    const el = distanceData.rows[0].elements[idx];
    if (el.status !== 'OK') return null;
    return {
      distance: el.distance?.text,
      duration: el.duration?.text,
    };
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

  const variantFlow = useCatalogVariantFlow({ onCartBuilt });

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
    if (isFcfaCurrency(currency)) return formatMoney(amount, currency);
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency,
    }).format(amount);
  };

  if (inventoryLoading || deliveryFeesLoading) {
    return (
      <Container
        maxWidth="lg"
        sx={{ py: 4, px: { xs: 0, sm: 2 } }}
      >
        <Box
          display="flex"
          justifyContent="center"
          alignItems="center"
          minHeight="400px"
        >
          <CircularProgress />
        </Box>
      </Container>
    );
  }

  if (inventoryError || deliveryFeesError) {
    return (
      <Container
        maxWidth="lg"
        sx={{ py: 4, px: { xs: 0, sm: 2 } }}
      >
        <Alert severity="error">
          Error loading data. Please try refreshing the page.
        </Alert>
      </Container>
    );
  }

  return (
    <Container
      maxWidth="lg"
      sx={{ py: { xs: 2, sm: 4 }, px: { xs: 0, sm: 2 } }}
    >
      {/* Error Alert */}
      {orderError && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {orderError}
        </Alert>
      )}

      {/* Header */}
      <Box sx={{ mb: { xs: 3, sm: 4 } }}>
        <Box
          sx={{
            display: 'flex',
            gap: 2,
            mb: 2,
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: { xs: 'flex-start', sm: 'center' },
          }}
        >
          <Typography
            variant="h4"
            component="h1"
            gutterBottom
            sx={{
              mb: 0,
              fontSize: { xs: '1.75rem', sm: '2.125rem' },
            }}
          >
            {t('client.dashboard.title', 'Client Dashboard')}
          </Typography>
          {user?.email_verified && <StatusBadge type="verified" />}
        </Box>
        <Typography
          variant="body1"
          color="text.secondary"
          sx={{ fontSize: { xs: '0.875rem', sm: '1rem' } }}
        >
          {t(
            'client.dashboard.welcome',
            'Welcome back, {{name}}! Browse available items and manage your orders.',
            {
              name:
                `${user?.first_name || ''} ${user?.last_name || ''}`.trim() ||
                user?.email ||
                '',
            }
          )}
        </Typography>
      </Box>

      {/* Address Alert */}
      <AddressAlert />

      {/* Orders Requiring Action */}
      {ordersRequiringAction.length > 0 && (
        <Paper sx={{ p: { xs: 2, sm: 3 }, mb: 3 }}>
          <Typography
            variant="h6"
            gutterBottom
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              fontSize: { xs: '1.1rem', sm: '1.25rem' },
            }}
          >
            <Assignment color="primary" />
            Orders Requiring Action ({ordersRequiringAction.length})
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, 1fr)',
                md: 'repeat(3, 1fr)',
              },
              gap: { xs: 2, sm: 3 },
            }}
          >
            {ordersRequiringAction.map((order) => (
              <OrderActionCard
                key={order.id}
                order={order}
                userType={
                  profile?.user_type_id as 'client' | 'business' | 'agent'
                }
                formatCurrency={formatCurrency}
                onActionComplete={refreshOrders}
              />
            ))}
          </Box>
        </Paper>
      )}

      {/* Inventory Items */}
      <Paper sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography
          variant="h6"
          gutterBottom
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            fontSize: { xs: '1.1rem', sm: '1.25rem' },
          }}
        >
          <Inventory color="primary" />
          Available Items
        </Typography>

        {/* Filter Component */}
        {inventoryItems.length > 0 && (
          <ItemsFilter
            items={inventoryItems}
            onFilterChange={setFilteredItems}
            loading={inventoryLoading}
          />
        )}

        {inventoryItems.length === 0 ? (
          <Box
            display="flex"
            justifyContent="center"
            alignItems="center"
            minHeight="200px"
            sx={{ p: { xs: 2, sm: 0 } }}
          >
            <Typography
              variant="body1"
              color="text.secondary"
              sx={{ textAlign: 'center' }}
            >
              No items available at the moment.
            </Typography>
          </Box>
        ) : (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, 1fr)',
                md: 'repeat(3, 1fr)',
                lg: 'repeat(4, 1fr)',
              },
              gap: { xs: 2, sm: 3 },
            }}
          >
            {(filteredItems.length > 0 ? filteredItems : inventoryItems).map(
              (item) => {
                const distanceInfo = getItemDistanceInfo(item);
                return (
                  <DashboardItemCard
                    key={item.id}
                    item={item}
                    viewsCount={item.viewsCount}
                    formatCurrency={formatCurrency}
                    onOrderClick={handleOrderClick}
                    onAddToCart={handleAddToCart}
                    estimatedDistance={item.distance_text ?? distanceInfo?.distance}
                    estimatedDuration={item.duration_text ?? distanceInfo?.duration}
                    distanceLoading={distanceLoading}
                    distanceError={distanceError}
                    showCartButtons={profile?.user_type_id === 'client'}
                    addToCartButtonText={t('cart.addToCart', 'Add to Cart')}
                    buyNowButtonText={t('cart.buyNow', 'Buy Now')}
                  />
                );
              }
            )}
          </Box>
        )}
      </Paper>

      <OrderConfirmationModal
        open={confirmationModalOpen}
        onClose={() => setConfirmationModalOpen(false)}
        orderNumber={undefined}
      />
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

export default Dashboard;
