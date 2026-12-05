import {
  Add,
  ArrowBack,
  Delete,
  FlightTakeoff,
  LocalShipping,
  Remove,
  ShoppingCart,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardMedia,
  Container,
  Divider,
  IconButton,
  Paper,
  Typography,
} from '@mui/material';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useLocation } from 'react-router-dom';
import { cartLineKey } from '../../contexts/cartLineKey';
import { useCart } from '../../contexts/CartContext';
import { useCheckoutPreflight } from '../../hooks/useCheckoutPreflight';
import { useExportCartPurge } from '../../hooks/useExportCartPurge';
import { toOrderItemVariantId } from '../../utils/shopperVariantSelection';
import {
  CheckoutTaxSummaryLines,
  checkoutTotalLabelDefault,
  checkoutTotalLabelKey,
} from '../common/CheckoutTaxSummaryLines';
import CheckoutProgressStepper from '../common/CheckoutProgressStepper';
import { EXPORT_BRAND_BLUE } from '../exports/ExportOnlyBadge';
import { formatMoney, isFcfaCurrency } from '../../utils/money';

const CartPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const reorderBanner = (
    location.state as { reorderBanner?: 'business_closed' | 'address_invalid' } | null
  )?.reorderBanner;
  const {
    cartItems,
    removeFromCart,
    updateQuantity,
    getCartByBusiness,
    getCartTotal,
  } = useCart();

  const exportPurge = useExportCartPurge();
  const exportRemovedNote =
    exportPurge.removedCount > 0 ? (
      <Alert
        severity="info"
        icon={<FlightTakeoff fontSize="inherit" />}
        onClose={exportPurge.dismiss}
        sx={{
          mb: 2,
          textAlign: 'left',
          // Export UI uses brand blue, not the teal info tone.
          bgcolor: '#EAF1FB',
          color: 'text.primary',
          '& .MuiAlert-icon, & .MuiAlert-action .MuiIconButton-root': { color: EXPORT_BRAND_BLUE },
        }}
        data-testid="cart-export-removed-note"
      >
        {t('exportItem.cartRemoved', {
          count: exportPurge.removedCount,
          defaultValue: '{{count}} item was removed: it’s export only.',
        })}
      </Alert>
    ) : null;

  const cartByBusiness = getCartByBusiness();
  const cartTotal = getCartTotal();

  const checkoutPreflightRequest = useMemo(() => {
    if (cartItems.length === 0) return null;
    return {
      items: cartItems.map((item) => {
        const itemVariantId = toOrderItemVariantId(item.variantId);
        return {
          business_inventory_id: item.inventoryItemId,
          quantity: item.quantity,
          ...(itemVariantId ? { item_variant_id: itemVariantId } : {}),
        };
      }),
      payment_timing: 'pay_now' as const,
    };
  }, [cartItems]);

  const checkoutPreflight = useCheckoutPreflight(
    checkoutPreflightRequest,
    cartItems.length > 0
  );

  const showTaxAtCheckoutNotice =
    checkoutPreflight?.tax_notice === 'calculated_at_checkout';

  const formatCurrency = (amount: number, currency = 'USD') => {
    if (isFcfaCurrency(currency)) return formatMoney(amount, currency);
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency,
    }).format(amount);
  };

  const handleProceedToCheckout = () => {
    navigate('/checkout');
  };

  const handleContinueShopping = () => {
    navigate('/items');
  };

  if (cartItems.length === 0) {
    return (
      <Container
        maxWidth="lg"
        sx={{ py: 4, px: { xs: 0, sm: 2 } }}
      >
        <Box sx={{ textAlign: 'center', py: 8 }}>
          {exportRemovedNote}
          <ShoppingCart sx={{ fontSize: 80, color: 'grey.400', mb: 2 }} />
          <Typography variant="h4" gutterBottom>
            {t('cart.empty', 'Your cart is empty')}
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
            {t('cart.emptyDescription', 'Add some items to get started')}
          </Typography>
          <Button
            variant="contained"
            size="large"
            onClick={handleContinueShopping}
          >
            {t('cart.continueShopping', 'Continue Shopping')}
          </Button>
        </Box>
      </Container>
    );
  }

  return (
    <Container
      maxWidth="lg"
      sx={{ py: 4, px: { xs: 0, sm: 2 } }}
    >
      {/* Header */}
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
        <IconButton onClick={() => navigate(-1)} sx={{ mr: 2 }}>
          <ArrowBack />
        </IconButton>
        <Typography variant="h4" component="h1">
          {t('cart.title', 'Shopping Cart')}
        </Typography>
      </Box>

      {/* Progress Stepper */}
      <CheckoutProgressStepper activeStep={0} />

      {exportRemovedNote}

      {reorderBanner === 'business_closed' ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t(
            'orders.reorder.businessClosedBanner',
            'This store is not accepting orders right now. You can keep these items in your cart and try again later.'
          )}
        </Alert>
      ) : null}
      {reorderBanner === 'address_invalid' ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t(
            'orders.reorder.addressInvalidBanner',
            'Your previous delivery address is no longer valid. Choose an address at checkout.'
          )}
        </Alert>
      ) : null}

      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', lg: 'row' },
          gap: 3,
        }}
      >
        {/* Cart Items */}
        <Box sx={{ flex: { xs: '1', lg: '2' } }}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            {t('cart.items', 'Items')} ({cartItems.length})
          </Typography>

          {Array.from(cartByBusiness.entries()).map(([businessId, items]) => (
            <Box key={businessId} sx={{ mb: 4 }}>
              <Typography variant="h6" sx={{ mb: 2, color: 'primary.main' }}>
                {t('cart.businessOrders', 'Orders by Business')}
              </Typography>

              {items.map((item) => (
                <Card
                  key={cartLineKey(item.inventoryItemId, item.variantId)}
                  sx={{ mb: 2 }}
                >
                  <CardContent>
                    <Box sx={{ display: 'flex', gap: 2 }}>
                      {/* Item Image */}
                      <CardMedia
                        component="img"
                        sx={{
                          width: 80,
                          height: 80,
                          borderRadius: 1,
                          objectFit: 'cover',
                        }}
                        image={
                          item.itemData.variantImageUrl ||
                          item.itemData.imageUrl ||
                          '/placeholder-item.jpg'
                        }
                        alt={item.itemData.name}
                      />

                      {/* Item Details */}
                      <Box sx={{ flex: 1 }}>
                        <Box sx={{ mb: 1 }}>
                          <Typography variant="h6" component="div">
                            {item.itemData.name}
                          </Typography>
                          {item.variantName ? (
                            <Typography
                              variant="body2"
                              color="text.secondary"
                            >
                              {item.variantName}
                            </Typography>
                          ) : null}
                        </Box>
                        {item.itemData.merchantCanAcceptOrders === false ? (
                          <Alert severity="info" sx={{ mb: 1, py: 0 }}>
                            {t(
                              'cart.merchantOpeningSoonNotice',
                              'This seller is finishing account setup. You can save items, but checkout opens once they are ready.'
                            )}
                          </Alert>
                        ) : null}
                        {item.itemData.hasActiveDeal &&
                        typeof item.itemData.originalPrice === 'number' &&
                        typeof item.itemData.discountedPrice === 'number' &&
                        item.itemData.originalPrice > 0 ? (
                          <Box sx={{ mb: 2 }}>
                            <Typography
                              variant="body2"
                              color="text.secondary"
                              sx={{ textDecoration: 'line-through' }}
                            >
                              {formatCurrency(
                                item.itemData.originalPrice,
                                item.itemData.currency
                              )}
                            </Typography>
                            <Typography variant="body1" color="primary" fontWeight="bold">
                              {formatCurrency(
                                item.itemData.discountedPrice!,
                                item.itemData.currency
                              )}{' '}
                              each
                            </Typography>
                          </Box>
                        ) : (
                          <Typography
                            variant="body2"
                            color="text.secondary"
                            sx={{ mb: 2 }}
                          >
                            {formatCurrency(
                              item.itemData.price,
                              item.itemData.currency
                            )}{' '}
                            each
                          </Typography>
                        )}

                        {/* Quantity Controls */}
                        <Box
                          sx={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 0.5,
                          }}
                        >
                          <Box
                            sx={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                            }}
                          >
                            <Box
                              sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1,
                              }}
                            >
                              <IconButton
                                size="small"
                                onClick={() =>
                                  updateQuantity(
                                    item.inventoryItemId,
                                    item.quantity - 1,
                                    item.variantId
                                  )
                                }
                                disabled={item.quantity <= 1}
                              >
                                <Remove />
                              </IconButton>
                              <Typography
                                variant="body1"
                                sx={{ minWidth: 20, textAlign: 'center' }}
                              >
                                {item.quantity}
                              </Typography>
                              <IconButton
                                size="small"
                                onClick={() =>
                                  updateQuantity(
                                    item.inventoryItemId,
                                    item.quantity + 1,
                                    item.variantId
                                  )
                                }
                                disabled={
                                  !!item.itemData.maxOrderQuantity &&
                                  item.quantity >= item.itemData.maxOrderQuantity
                                }
                              >
                                <Add />
                              </IconButton>
                            </Box>

                            <Box
                              sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1,
                              }}
                            >
                              {(() => {
                                const hasDeal =
                                  item.itemData.hasActiveDeal &&
                                  typeof item.itemData.originalPrice ===
                                    'number' &&
                                  typeof item.itemData.discountedPrice ===
                                    'number' &&
                                  item.itemData.originalPrice > 0;
                                const unitPrice = hasDeal
                                  ? item.itemData.discountedPrice!
                                  : item.itemData.price;
                                const lineTotal = unitPrice * item.quantity;
                                return (
                                  <Typography variant="h6" color="primary">
                                    {formatCurrency(
                                      lineTotal,
                                      item.itemData.currency
                                    )}
                                  </Typography>
                                );
                              })()}
                              <IconButton
                                size="small"
                                onClick={() =>
                                  removeFromCart(
                                    item.inventoryItemId,
                                    item.variantId
                                  )
                                }
                                color="error"
                              >
                                <Delete />
                              </IconButton>
                            </Box>
                          </Box>

                          {item.itemData.maxOrderQuantity && (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ mt: 0.5 }}
                            >
                              {t(
                                'cart.maxOrderQuantity',
                                'Max {{count}} per order for this item',
                                { count: item.itemData.maxOrderQuantity }
                              )}
                            </Typography>
                          )}
                        </Box>
                      </Box>
                    </Box>
                  </CardContent>
                </Card>
              ))}
            </Box>
          ))}
        </Box>

        {/* Cart Summary */}
        <Box sx={{ flex: { xs: '1', lg: '1' } }}>
          <Paper sx={{ p: 3, position: 'sticky', top: 20 }}>
            <Typography variant="h6" sx={{ mb: 2 }}>
              {t('cart.orderSummary', 'Order Summary')}
            </Typography>

            <Box sx={{ mb: 2 }}>
              <Box
                sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}
              >
                <Typography variant="body2">
                  {t('cart.subtotal', 'Subtotal')} ({t('cart.itemCount', '{{count}} item(s)', { count: cartItems.length })})
                </Typography>
                <Typography variant="body2">
                  {formatCurrency(Number(cartTotal) || 0, cartItems[0].itemData.currency)}
                </Typography>
              </Box>

              <Box
                sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}
              >
                <Typography variant="body2">
                  {t('cart.deliveryFee', 'Delivery Fee')}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {t('cart.calculatedAtCheckout', 'Calculated at checkout')}
                </Typography>
              </Box>
            </Box>

            <CheckoutTaxSummaryLines show={showTaxAtCheckoutNotice} namespace="cart" />

            <Divider sx={{ my: 2 }} />

            <Box
              sx={{ display: 'flex', justifyContent: 'space-between', mb: 3 }}
            >
              <Typography variant="h6">
                {t(
                  checkoutTotalLabelKey(showTaxAtCheckoutNotice, 'cart'),
                  checkoutTotalLabelDefault(showTaxAtCheckoutNotice, 'cart')
                )}
              </Typography>
              <Typography variant="h6" color="primary">
                {formatCurrency(Number(cartTotal) || 0, cartItems[0].itemData.currency)}
              </Typography>
            </Box>

            {/* Delivery ETA Trust Strip */}
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                mb: 2,
                p: 1.5,
                bgcolor: 'primary.50',
                borderRadius: 1,
                border: '1px solid',
                borderColor: 'primary.200',
              }}
            >
              <LocalShipping sx={{ color: 'primary.main', fontSize: 20 }} />
              <Typography variant="caption" color="primary.main">
                {t('cart.deliveryEstimate', 'Usually 1–3 hrs · fee shown at checkout')}
              </Typography>
            </Box>

            {cartByBusiness.size > 1 && (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {t(
                  'cart.multipleOrdersNotice',
                  'Your items will be split into {{count}} separate orders',
                  { count: cartByBusiness.size }
                )}
              </Typography>
            )}

            <Button
              variant="contained"
              color="cta"
              fullWidth
              size="large"
              onClick={handleProceedToCheckout}
              sx={{ mb: 2 }}
            >
              {t('cart.placeOrder', 'Place order')}
            </Button>

            <Button
              variant="outlined"
              fullWidth
              onClick={handleContinueShopping}
            >
              {t('cart.continueShopping', 'Continue Shopping')}
            </Button>
          </Paper>
        </Box>
      </Box>
    </Container>
  );
};

export default CartPage;
