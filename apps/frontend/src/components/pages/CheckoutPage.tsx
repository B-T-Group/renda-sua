import { preflightBlockerText } from '../../utils/checkoutBlockerText';
import { ArrowBack, Lock, MyLocation } from '@mui/icons-material';
import {
  payAfterCopyVariantForPreflight,
  resolveCreatedPayAfter,
} from '../../utils/payAfterConfirm';
import { computeSellerOrderTotal } from '../../utils/checkoutOrderTotal';
import { preflightGroupsAllowEatIn } from '../../utils/eatInEligibility';
import { PayAfterConfirmExplainer } from '../checkout/PayAfterConfirmExplainer';
import { FoodServiceChoice } from '../orders/FoodServiceChoice';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardMedia,
  CircularProgress,
  Container,
  Divider,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { CartItem, useCart } from '../../contexts/CartContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useAddressManager } from '../../hooks/useAddressManager';
import { useCurrentLocationAddress } from '../../hooks/useCurrentLocationAddress';
import { useApiClient } from '../../hooks/useApiClient';
import { useCheckout } from '../../hooks/useCheckout';
import { useCheckoutPreflightState } from '../../hooks/useCheckoutPreflight';
import { CashAtPickupPaymentSelector } from '../checkout/CashAtPickupPaymentSelector';
import { CashAtDeliveryPaymentSelector } from '../checkout/CashAtDeliveryPaymentSelector';
import {
  type CheckoutPaymentMethodChoice,
  findCashPickupBlocker,
  resolveCheckoutPaymentMethodChoice,
} from '../../utils/cashAtPickup';
import { useDiscountCode } from '../../hooks/useDiscountCode';
import { useFastDeliveryConfig } from '../../hooks/useFastDeliveryConfig';
import { useUpdateRecipient } from '../../hooks/useRecipients';
import {
  isCoveredDeliveryWindow,
  isDeliveryUnavailableError,
  resolveCheckoutPaymentTiming,
  resolveDeliveryCoverage,
} from '../../utils/checkoutPresentation';
import { toOrderItemVariantId } from '../../utils/shopperVariantSelection';
import {
  SITE_EVENT_CHECKOUT_DELIVERY_UNAVAILABLE_SHOWN,
  SITE_EVENT_CHECKOUT_ORDER_CREATED_PICKUP,
  SITE_EVENT_CHECKOUT_SWITCHED_TO_PICKUP,
  useTrackSiteEvent,
} from '../../hooks/useTrackSiteEvent';
import { ClientMobileMoneyPhoneSection } from '../common/ClientMobileMoneyPhoneSection';
import CheckoutInlinePhone, { type SavedCheckoutPhone } from '../checkout/CheckoutInlinePhone';
import { isPhoneRequiredError, localizedPurchasePhoneMessage } from '../../utils/checkoutPhoneError';
import { focusInlineCheckoutPhone, registerInlineCheckoutPhone } from '../../utils/phoneNumberRequiredEvents';
import CoveredDeliverySlotPicker from '../common/CoveredDeliverySlotPicker';
import DeliveryTimeWindowSelector, {
  DeliveryWindowData,
} from '../common/DeliveryTimeWindowSelector';
import { CookedFoodClosedAlert } from '../common/CookedFoodClosedAlert';
import FastDeliveryOption from '../common/FastDeliveryOption';
import {
  CheckoutTaxSummaryLines,
  checkoutTotalLabelDefault,
  checkoutTotalLabelKey,
} from '../common/CheckoutTaxSummaryLines';
import { ReservationDepositNote } from '../checkout/ReservationDepositNote';
import { buildMomoAwaitingPaymentTo } from '../../utils/momoAwaitingPaymentNav';
import PlacingOrderOverlay from '../common/PlacingOrderOverlay';
import AddressDialog, { AddressFormData } from '../dialogs/AddressDialog';
import DiasporaCheckoutBanner from '../checkout/DiasporaCheckoutBanner';
import AlcoholAgeConfirm from '../checkout/AlcoholAgeConfirm';
import { CheckoutDelayNotes } from '../store/MerchantPresenceLine';
import { DeliveryAddressEmptyState } from '../checkout/DeliveryAddressEmptyState';
import { DeliveryAddressCheckNotice } from '../checkout/DeliveryAddressCheckNotice';
import {
  deliveryAddressCheckBlocks,
  deliveryAddressCheckStatus,
} from '../../utils/deliveryAddressCheck';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import PayerChargeSummary from '../checkout/PayerChargeSummary';
import RecipientDetailsSection from '../checkout/RecipientDetailsSection';
import CheckoutProgressStepper from '../common/CheckoutProgressStepper';
import {
  EMPTY_RECIPIENT_DRAFT,
  buildRecipientPayload,
  dropOffAddressesForFulfillment,
  isCrossBorderCheckout,
  isRecipientDraftIncomplete,
  type RecipientDraft,
} from '../../utils/diasporaCheckout';
import { formatMoney } from '../../utils/money';
import { shouldShowDeliveryFeeRow } from '../../utils/deliveryFeeRow';

// Loading Skeleton Component
const CheckoutPageSkeleton: React.FC = () => (
  <Container
        maxWidth="xl"
        sx={{ py: { xs: 2, md: 4 }, px: { xs: 0, sm: 2 } }}
      >
    <Skeleton variant="text" width={200} height={40} sx={{ mb: 3 }} />
    <Grid container spacing={3}>
      <Grid size={{ xs: 12, lg: 8 }}>
        <Skeleton
          variant="rectangular"
          height={400}
          sx={{ borderRadius: 2, mb: 3 }}
        />
        <Skeleton variant="rectangular" height={300} sx={{ borderRadius: 2 }} />
      </Grid>
      <Grid size={{ xs: 12, lg: 4 }}>
        <Skeleton variant="rectangular" height={500} sx={{ borderRadius: 2 }} />
      </Grid>
    </Grid>
  </Container>
);

// Order Summary Component for multiple items
interface BusinessDeliveryFee {
  businessId: string;
  deliveryFee: number | null;
  loading: boolean;
  error: string | null;
  isFirstOrderClient?: boolean;
  firstOrderBaseDeliveryDiscountAmount?: number;
  fullDeliveryFeeWithoutPromo?: number;
  deliveryFeeWaived?: boolean;
  deliveryFeeBeforeWaiver?: number | null;
}

function sharedDepositCopy(
  groups: Array<{
    deposit_minimum_applied?: boolean;
    deposit_percent?: number | null;
  }>
): { minimumApplied: boolean; percent: number | null } {
  if (groups.some((group) => group.deposit_minimum_applied === true)) {
    return { minimumApplied: true, percent: null };
  }
  const first = groups[0]?.deposit_percent ?? null;
  const shared = groups.every((group) => (group.deposit_percent ?? null) === first);
  return { minimumApplied: false, percent: shared ? first : null };
}

interface OrderSummaryProps {
  cartItems: CartItem[];
  businessDeliveryFees: Map<string, BusinessDeliveryFee>;
  fulfillment: 'delivery' | 'pickup';
  /** Seller groups that currently cannot deliver (reason-blind). */
  unavailableBusinessIds: Set<string>;
  formatCurrency: (amount: number, currency?: string) => string;
  discountCodeDraft: string;
  onDiscountCodeDraftChange: (value: string) => void;
  onApplyDiscountCode: () => void;
  onClearDiscountCode: () => void;
  appliedDiscountCode: string;
  discountPercentage: number;
  discountLoading: boolean;
  discountError: string | null;
  showTaxAtCheckoutNotice?: boolean;
  depositBreakdown?: {
    depositAmount: number;
    amountDue: number;
    minimumApplied: boolean;
    percent: number | null;
  } | null;
  serviceFeeByBusinessId?: Record<string, number>;
  cashAtPickupActive?: boolean;
  preflightSubtotalByBusinessId?: Record<string, number>;
}

const OrderSummary: React.FC<OrderSummaryProps> = ({
  cartItems,
  businessDeliveryFees,
  fulfillment,
  unavailableBusinessIds,
  formatCurrency,
  discountCodeDraft,
  onDiscountCodeDraftChange,
  onApplyDiscountCode,
  onClearDiscountCode,
  appliedDiscountCode,
  discountPercentage,
  discountLoading,
  discountError,
  showTaxAtCheckoutNotice = false,
  depositBreakdown = null,
  serviceFeeByBusinessId = {},
  cashAtPickupActive = false,
  preflightSubtotalByBusinessId = {},
}) => {
  const { t } = useTranslation();
  const { getCartByBusiness } = useCart();

  const cartByBusiness = getCartByBusiness();
  const firstBusinessId = Array.from(cartByBusiness.entries())[0]?.[0];

  // Get currency from cart items (all items should have the same currency)
  const currency = cartItems.length > 0 ? cartItems[0].itemData.currency : 'USD';

  // Calculate totals per business order
  const businessTotals = Array.from(cartByBusiness.entries()).map(([businessId, items]) => {
    const cartSubtotal = items.reduce(
      (sum, item) => sum + item.itemData.price * item.quantity,
      0
    );
    const serverSubtotal = preflightSubtotalByBusinessId[businessId];
    const subtotal =
      cashAtPickupActive && serverSubtotal != null && Number.isFinite(serverSubtotal)
        ? serverSubtotal
        : cartSubtotal;
    const deliveryFeeData = businessDeliveryFees.get(businessId);
    const deliveryFee = deliveryFeeData?.deliveryFee || 0;
    // The delivery quote already includes the fast base (fast replaces normal): never add it again.
    const orderTotal = computeSellerOrderTotal(subtotal, deliveryFee);
    
    return {
      businessId,
      items,
      subtotal,
      deliveryFee,
      firstOrderBaseDeliveryDiscountAmount:
        deliveryFeeData?.firstOrderBaseDeliveryDiscountAmount ?? 0,
      fullDeliveryFeeWithoutPromo: deliveryFeeData?.fullDeliveryFeeWithoutPromo,
      deliveryFeeWaived: deliveryFeeData?.deliveryFeeWaived === true,
      deliveryFeeBeforeWaiver: deliveryFeeData?.deliveryFeeBeforeWaiver,
      orderTotal,
      deliveryFeeLoading: deliveryFeeData?.loading || false,
      deliveryFeeError: deliveryFeeData?.error || null,
    };
  });

  // Calculate grand total
  const grandTotal = businessTotals.reduce(
    (sum, business) => sum + business.orderTotal,
    0
  );
  const canApplyDiscountCode = cartByBusiness.size === 1;
  const discountAmount =
    canApplyDiscountCode && appliedDiscountCode && discountPercentage > 0
      ? Number(((grandTotal * discountPercentage) / 100).toFixed(2))
      : 0;
  const grandTotalAfterDiscount = Math.max(0, grandTotal - discountAmount);
  const feeFor = (businessId: string) =>
    Number(serviceFeeByBusinessId[businessId]) || 0;
  const serviceFeeTotal = businessTotals.reduce(
    (sum, business) => sum + feeFor(business.businessId),
    0
  );
  const payableTotal = Number((grandTotalAfterDiscount + serviceFeeTotal).toFixed(2));

  return (
    <Paper sx={{ p: 3 }}>
      <Typography variant="h6" sx={{ mb: 3 }}>
        {t('checkout.orderSummary', 'Order Summary')}
      </Typography>

      {/* Orders by Business */}
      {businessTotals.map((business) => (
        <Box key={business.businessId} sx={{ mb: 4 }}>
          <Typography variant="subtitle1" sx={{ mb: 2, color: 'primary.main', fontWeight: 600 }}>
            {t('checkout.businessOrder', 'Order from Business')}
          </Typography>

          {fulfillment === 'delivery' &&
            unavailableBusinessIds.has(business.businessId) && (
              <Alert severity="warning" sx={{ mb: 2 }}>
                {t(
                  'orders.deliveryAvailability.groupUnavailable',
                  'This seller cannot deliver right now.'
                )}
              </Alert>
            )}

          {/* Items */}
          {business.items.map((item) => (
            <Box
              key={item.inventoryItemId}
              sx={{ display: 'flex', gap: 2, mb: 2 }}
            >
              <CardMedia
                component="img"
                sx={{
                  width: 60,
                  height: 60,
                  borderRadius: 1,
                  objectFit: 'cover',
                }}
                image={item.itemData.imageUrl || '/placeholder-item.jpg'}
                alt={item.itemData.name}
              />
              <Box sx={{ flex: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  {item.itemData.name}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {formatCurrency(item.itemData.price, item.itemData.currency)}{' '}
                  × {item.quantity}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  {formatCurrency(
                    item.itemData.price * item.quantity,
                    item.itemData.currency
                  )}
                </Typography>
              </Box>
            </Box>
          ))}

          <Divider sx={{ my: 2 }} />

          {/* Per-business totals */}
          <Box sx={{ mb: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
              <Typography variant="body2" color="text.secondary">
                {t('checkout.subtotal', 'Subtotal')}
              </Typography>
              <Typography variant="body2" fontWeight="medium">
                {formatCurrency(business.subtotal, currency)}
              </Typography>
            </Box>

            {fulfillment !== 'pickup' &&
            (business.deliveryFee == null && !business.deliveryFeeWaived
              ? true
              : shouldShowDeliveryFeeRow(business.deliveryFee, {
                  loading: business.deliveryFeeLoading,
                  error: !!business.deliveryFeeError,
                  waived: business.deliveryFeeWaived,
                  fullBefore: business.fullDeliveryFeeWithoutPromo,
                })) ? (
            // Delivery is 0 (eat-in, free delivery): leave the row out.
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
              <Typography variant="body2" color="text.secondary">
                {t('checkout.deliveryFee', 'Delivery Fee')}
              </Typography>
              <Box sx={{ textAlign: 'right' }}>
                {business.deliveryFeeLoading ? (
                  <CircularProgress size={16} />
                ) : business.deliveryFeeError ? (
                  <Typography variant="body2" color="error" component="span">
                    {t('checkout.deliveryFeeError', 'Error calculating')}
                  </Typography>
                ) : business.deliveryFeeWaived ? (
                  <>
                    {business.deliveryFeeBeforeWaiver != null &&
                    business.deliveryFeeBeforeWaiver > 0 ? (
                      <Typography
                        variant="body2"
                        component="span"
                        sx={{
                          textDecoration: 'line-through',
                          color: 'text.secondary',
                          mr: 1,
                        }}
                      >
                        {formatCurrency(business.deliveryFeeBeforeWaiver, currency)}
                      </Typography>
                    ) : null}
                    <Typography variant="body2" fontWeight="medium" component="span" color="success.main">
                      {t('orders.deliveryFeeWaived', 'Waived')}
                    </Typography>
                  </>
                ) : business.fullDeliveryFeeWithoutPromo != null &&
                  business.fullDeliveryFeeWithoutPromo > business.deliveryFee &&
                  business.businessId === firstBusinessId ? (
                  <>
                    <Typography
                      variant="body2"
                      component="span"
                      sx={{
                        textDecoration: 'line-through',
                        color: 'text.secondary',
                        mr: 1,
                      }}
                    >
                      {formatCurrency(business.fullDeliveryFeeWithoutPromo, currency)}
                    </Typography>
                    <Typography variant="body2" fontWeight="medium" component="span">
                      {formatCurrency(business.deliveryFee, currency)}
                    </Typography>
                  </>
                ) : (
                  <Typography variant="body2" fontWeight="medium" component="span">
                    {formatCurrency(business.deliveryFee, currency)}
                  </Typography>
                )}
              </Box>
            </Box>
            ) : null}

            {fulfillment !== 'pickup' &&
              !business.deliveryFeeLoading &&
              !business.deliveryFeeError &&
              business.firstOrderBaseDeliveryDiscountAmount > 0 &&
              business.businessId === firstBusinessId && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                  <Typography variant="body2" color="success.main">
                    {t('checkout.firstDeliveryDiscount', 'First delivery discount')}
                  </Typography>
                  <Typography variant="body2" color="success.main" fontWeight="medium">
                    −
                    {formatCurrency(
                      business.firstOrderBaseDeliveryDiscountAmount,
                      currency
                    )}
                  </Typography>
                </Box>
              )}

            {cashAtPickupActive ? (
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                <Box>
                  <Typography variant="body2" color="success.main" fontWeight="medium">
                    {t('checkout.serviceFee', 'Service fee')}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {t('checkout.cashAtPickup.zeroFeesNote', '0% commission & $0 service fee')}
                  </Typography>
                </Box>
                <Typography variant="body2" fontWeight="bold" color="success.main">
                  {t('checkout.cashAtPickup.freeBadge', 'Free ($0 fee)')}
                </Typography>
              </Box>
            ) : feeFor(business.businessId) > 0 ? (
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                <Box>
                  <Typography variant="body2" color="text.secondary">
                    {t('checkout.serviceFee', 'Service fee')}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {t('checkout.serviceFeeHint', 'Helps us run secure checkout')}
                  </Typography>
                </Box>
                <Typography variant="body2" fontWeight="medium">
                  {formatCurrency(feeFor(business.businessId), currency)}
                </Typography>
              </Box>
            ) : null}

            <Divider sx={{ my: 1.5 }} />

            <CheckoutTaxSummaryLines
              show={showTaxAtCheckoutNotice}
              namespace="checkout"
            />

            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography
                variant={cartByBusiness.size > 1 ? 'body1' : 'h6'}
                fontWeight="bold"
              >
                {cartByBusiness.size > 1
                  ? t(
                      showTaxAtCheckoutNotice
                        ? 'checkout.orderTotalBeforeTax'
                        : 'checkout.orderTotal',
                      showTaxAtCheckoutNotice
                        ? 'Order total (before tax)'
                        : 'Order Total'
                    )
                  : t(
                      checkoutTotalLabelKey(showTaxAtCheckoutNotice, 'checkout'),
                      checkoutTotalLabelDefault(showTaxAtCheckoutNotice, 'checkout')
                    )}
              </Typography>
              <Typography
                variant={cartByBusiness.size > 1 ? 'body1' : 'h6'}
                fontWeight="bold"
                color="primary"
              >
                {formatCurrency(
                  business.orderTotal + feeFor(business.businessId),
                  currency
                )}
              </Typography>
            </Box>
          </Box>
        </Box>
      ))}

      {depositBreakdown ? (
        <Box sx={{ mb: 2 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
            <Typography variant="body2" color="text.secondary">
              {t('deposit.dueNow', 'Due now (deposit)')}
            </Typography>
            <Typography variant="body2" fontWeight="medium">
              {formatCurrency(depositBreakdown.depositAmount, currency)}
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <Typography variant="body2" color="text.secondary">
              {t('deposit.amountDue', 'Amount due')}
            </Typography>
            <Typography variant="body2" fontWeight="medium">
              {formatCurrency(depositBreakdown.amountDue, currency)}
            </Typography>
          </Box>
          <ReservationDepositNote
            minimumApplied={depositBreakdown.minimumApplied}
            percent={depositBreakdown.percent}
          />
        </Box>
      ) : null}

      {cartByBusiness.size > 1 && (
        <>
          <Divider sx={{ my: 2 }} />
          <CheckoutTaxSummaryLines
            show={showTaxAtCheckoutNotice}
            namespace="checkout"
          />
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
            <Typography variant="h6" fontWeight="bold">
              {t(
                checkoutTotalLabelKey(showTaxAtCheckoutNotice, 'checkout'),
                checkoutTotalLabelDefault(showTaxAtCheckoutNotice, 'checkout')
              )}
            </Typography>
            <Typography variant="h6" fontWeight="bold" color="primary">
              {formatCurrency(payableTotal, currency)}
            </Typography>
          </Box>
          {discountAmount > 0 && (
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
              <Typography variant="body2" color="success.main">
                {t('orders.discountCode.discount', 'Discount')}
              </Typography>
              <Typography variant="body2" color="success.main" fontWeight="medium">
                −{formatCurrency(discountAmount, currency)}
              </Typography>
            </Box>
          )}
          <Box sx={{ mb: 2 }}>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>
              {t('orders.discountCode.label', 'Discount code')}
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField
                size="small"
                fullWidth
                value={discountCodeDraft}
                onChange={(e) => onDiscountCodeDraftChange(e.target.value)}
                disabled={discountLoading || !canApplyDiscountCode}
                placeholder={t('orders.discountCode.placeholder', 'Enter code')}
                error={!!discountError}
                helperText={
                  !canApplyDiscountCode
                    ? t(
                        'orders.discountCode.singleOrderOnly',
                        'Discount codes can only be applied when your cart contains items from a single business.'
                      )
                    : discountError
                      ? discountError
                      : appliedDiscountCode
                        ? t(
                            'orders.discountCode.applied',
                            'Applied: {{code}} ({{pct}}% off)',
                            { code: appliedDiscountCode, pct: discountPercentage }
                          )
                        : ' '
                }
              />
              {appliedDiscountCode ? (
                <Button
                  variant="outlined"
                  onClick={onClearDiscountCode}
                  disabled={discountLoading || !canApplyDiscountCode}
                  sx={{ whiteSpace: 'nowrap' }}
                >
                  {t('common.clear', 'Clear')}
                </Button>
              ) : (
                <Button
                  variant="contained"
                  onClick={onApplyDiscountCode}
                  disabled={
                    !discountCodeDraft.trim() || discountLoading || !canApplyDiscountCode
                  }
                  sx={{ whiteSpace: 'nowrap' }}
                  startIcon={discountLoading ? <CircularProgress size={16} /> : undefined}
                >
                  {t('orders.discountCode.apply', 'Apply')}
                </Button>
              )}
            </Stack>
          </Box>
          <Alert severity="info" sx={{ mt: 2 }}>
            {t(
              'checkout.multipleOrdersNotice',
              'Your items will be split into {{count}} separate orders',
              { count: cartByBusiness.size }
            )}
          </Alert>
        </>
      )}

      {cartByBusiness.size === 1 && (
        <>
          <Divider sx={{ my: 2 }} />
          {discountAmount > 0 && (
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
              <Typography variant="body2" color="success.main">
                {t('orders.discountCode.discount', 'Discount')}
              </Typography>
              <Typography variant="body2" color="success.main" fontWeight="medium">
                −{formatCurrency(discountAmount, currency)}
              </Typography>
            </Box>
          )}
          <CheckoutTaxSummaryLines
            show={showTaxAtCheckoutNotice}
            namespace="checkout"
          />
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
            <Typography variant="h6" fontWeight="bold">
              {t(
                checkoutTotalLabelKey(showTaxAtCheckoutNotice, 'checkout'),
                checkoutTotalLabelDefault(showTaxAtCheckoutNotice, 'checkout')
              )}
            </Typography>
            <Typography variant="h6" fontWeight="bold" color="primary">
              {formatCurrency(payableTotal, currency)}
            </Typography>
          </Box>
          <Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>
              {t('orders.discountCode.label', 'Discount code')}
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField
                size="small"
                fullWidth
                value={discountCodeDraft}
                onChange={(e) => onDiscountCodeDraftChange(e.target.value)}
                disabled={discountLoading}
                placeholder={t('orders.discountCode.placeholder', 'Enter code')}
                error={!!discountError}
                helperText={
                  discountError
                    ? discountError
                    : appliedDiscountCode
                      ? t(
                          'orders.discountCode.applied',
                          'Applied: {{code}} ({{pct}}% off)',
                          { code: appliedDiscountCode, pct: discountPercentage }
                        )
                      : ' '
                }
              />
              {appliedDiscountCode ? (
                <Button
                  variant="outlined"
                  onClick={onClearDiscountCode}
                  disabled={discountLoading}
                  sx={{ whiteSpace: 'nowrap' }}
                >
                  {t('common.clear', 'Clear')}
                </Button>
              ) : (
                <Button
                  variant="contained"
                  onClick={onApplyDiscountCode}
                  disabled={!discountCodeDraft.trim() || discountLoading}
                  sx={{ whiteSpace: 'nowrap' }}
                  startIcon={discountLoading ? <CircularProgress size={16} /> : undefined}
                >
                  {t('orders.discountCode.apply', 'Apply')}
                </Button>
              )}
            </Stack>
          </Box>
        </>
      )}
    </Paper>
  );
};

const CheckoutPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const reorderPrefill = location.state as
    | {
        deliveryAddressId?: string;
        fulfillmentMethod?: 'delivery' | 'pickup' | 'shipping';
      }
    | null;
  const { cartItems } = useCart();
  const { profile, refetch: refetchProfile } = useUserProfileContext();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  // State
  const [fulfillment, setFulfillment] = useState<'delivery' | 'pickup'>(
    reorderPrefill?.fulfillmentMethod === 'pickup' ? 'pickup' : 'delivery'
  );
  const [eatIn, setEatIn] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<CheckoutPaymentMethodChoice>('online');
  const [selectedAddressId, setSelectedAddressId] = useState<string>(
    reorderPrefill?.deliveryAddressId ?? ''
  );
  // Debounce address switches so changing addresses sends one preflight.
  const preflightAddressId = useDebouncedValue(selectedAddressId, 300);
  const addressCheckPending = preflightAddressId !== selectedAddressId;
  const deliveryAddressPickerRef = useRef<HTMLDivElement | null>(null);
  const [linkedPaymentPhoneId, setLinkedPaymentPhoneId] = useState<string | null>(null);
  const [linkedPaymentPhoneE164, setLinkedPaymentPhoneE164] = useState<string | null>(null);
  const [momoPhoneError, setMomoPhoneError] = useState<string | null>(null);
  const [serverPhoneRequired, setServerPhoneRequired] = useState(false);
  const [savedCheckoutPhone, setSavedCheckoutPhone] = useState<SavedCheckoutPhone | null>(null);
  const savedCheckoutPhoneRef = useRef<SavedCheckoutPhone | null>(null);
  const [phoneContinuePending, setPhoneContinuePending] = useState(false);
  useEffect(
    () =>
      registerInlineCheckoutPhone(() => {
        document.getElementById('checkout-inline-phone')?.scrollIntoView?.({
          behavior: 'smooth',
          block: 'center',
        });
      }),
    []
  );
  const [sendingToSomeoneElse, setSendingToSomeoneElse] = useState(false);
  // Diaspora orders always go to a local recipient, so treat them as "someone else".
  // Kept from the last preflight so the request itself can carry the recipient.
  const [recipientRequired, setRecipientRequired] = useState(false);
  const recipientActive = sendingToSomeoneElse || recipientRequired;
  const [recipient, setRecipient] = useState<RecipientDraft>(
    EMPTY_RECIPIENT_DRAFT
  );
  const updateRecipientMutation = useUpdateRecipient();
  const [requiresFastDelivery, setRequiresFastDelivery] = useState(false);
  const [deliveryWindow, setDeliveryWindow] =
    useState<DeliveryWindowData | null>(null);
  const [isCheckoutInProgress, setIsCheckoutInProgress] = useState(false);
  const placingOrderRef = useRef(false);
  const {
    appliedCode: appliedDiscountCode,
    discountPercentage,
    loading: discountLoading,
    error: discountError,
    applyCode: applyDiscountCode,
    clear: clearDiscountCode,
  } = useDiscountCode();
  const [discountCodeDraft, setDiscountCodeDraft] = useState('');

  const handleDeliveryWindowChange = useCallback(
    (data: DeliveryWindowData | null) => {
      setDeliveryWindow(data);
    },
    []
  );

  // Clear any previously selected slot when switching between delivery and
  // pickup, since each mode fetches slots for a different location/hours.
  useEffect(() => {
    setDeliveryWindow(null);
  }, [fulfillment]);

  // Address Dialog State
  const [addressDialogOpen, setAddressDialogOpen] = useState(false);
  const [addressFormData, setAddressFormData] = useState<AddressFormData>({
    address_line_1: '',
    address_line_2: '',
    city: '',
    state: '',
    postal_code: '',
    country: '',
    address_type: 'home',
    is_primary: false,
  });

  // Get client addresses
  const {
    addresses,
    loading: addressesLoading,
    addAddress,
    fetchAddresses,
  } = useAddressManager({
    entityType: 'client',
    entityId: profile?.client?.id || '',
    onAddressesChanged: refetchProfile,
  });

  const { status: currentLocationStatus, resolve: resolveCurrentLocation } =
    useCurrentLocationAddress();
  const autoLocated = useRef(false);
  const addressLoadStarted = useRef(false);

  const applyCurrentLocation = useCallback(async () => {
    const id = await resolveCurrentLocation();
    if (!id) return;
    await fetchAddresses();
    setSelectedAddressId(id);
  }, [fetchAddresses, resolveCurrentLocation]);

  useEffect(() => {
    if (addressesLoading) addressLoadStarted.current = true;
  }, [addressesLoading]);

  const recipientPayload = useMemo(
    () => buildRecipientPayload({ sendingToSomeoneElse: recipientActive, recipient }),
    [recipientActive, recipient]
  );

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
      fulfillment_method: fulfillment,
      ...(fulfillment === 'pickup'
        ? { payment_method: selectedPaymentMethod }
        : {}),
      ...(fulfillment === 'delivery' && preflightAddressId
        ? { delivery_address_id: preflightAddressId }
        : {}),
      // Omit timing so the server infers PAD when MoMo pay-now delivery is off.
      ...(recipientActive ? { sending_to_someone_else: true } : {}),
      ...(recipientPayload ? { recipient: recipientPayload } : {}),
    };
  }, [
    cartItems,
    fulfillment,
    selectedPaymentMethod,
    preflightAddressId,
    recipientActive,
    recipientPayload,
  ]);

  const [preflightRefreshKey, setPreflightRefreshKey] = useState(0);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const {
    config: checkoutPreflight,
    loading: checkoutPreflightLoading,
  } = useCheckoutPreflightState(
    checkoutPreflightRequest,
    cartItems.length > 0,
    preflightRefreshKey
  );
  // #594: cart-level coverage (every non-ASAP seller covers these slots).
  const deliveryCoverage = useMemo(
    () => resolveDeliveryCoverage(checkoutPreflight?.delivery_availability),
    [checkoutPreflight?.delivery_availability]
  );

  const diaspora = checkoutPreflight?.diaspora ?? null;
  useEffect(() => {
    if (!checkoutPreflight) return;
    setRecipientRequired(checkoutPreflight.diaspora?.is_diaspora === true);
  }, [checkoutPreflight]);
  const crossBorderCheckout = isCrossBorderCheckout(diaspora);
  const diasporaNeedsRecipientAddress =
    diaspora?.is_diaspora === true && fulfillment === 'delivery';
  const selectableAddresses = useMemo(() => {
    if (!diasporaNeedsRecipientAddress) return addresses;
    const allowed = new Set(
      dropOffAddressesForFulfillment(
        addresses.map((row) => ({
          id: row.address.id,
          country: row.address.country,
        })),
        diaspora?.fulfillment_country,
        true
      ).map((row) => row.id)
    );
    return addresses.filter((row) => allowed.has(row.address.id));
  }, [
    addresses,
    diaspora?.fulfillment_country,
    diasporaNeedsRecipientAddress,
  ]);
  const selectedAddress = selectableAddresses.find(
    (addr) => addr.address.id === selectedAddressId
  )?.address;

  useEffect(() => {
    if (fulfillment !== 'delivery' || sendingToSomeoneElse) return;
    if (diaspora?.is_diaspora) return;
    if (!addressLoadStarted.current || addressesLoading) return;
    if (addresses.length > 0 || selectedAddressId) return;
    if (autoLocated.current) return;
    autoLocated.current = true;
    void applyCurrentLocation();
  }, [
    addresses.length,
    addressesLoading,
    applyCurrentLocation,
    diaspora?.is_diaspora,
    fulfillment,
    selectedAddressId,
    sendingToSomeoneElse,
  ]);

  useEffect(() => {
    if (!selectedAddressId) return;
    const stillSelectable = selectableAddresses.some(
      (row) => row.address.id === selectedAddressId
    );
    if (!stillSelectable) setSelectedAddressId('');
  }, [selectableAddresses, selectedAddressId]);

  const recipientIncomplete = isRecipientDraftIncomplete({
    sendingToSomeoneElse: recipientActive,
    recipient,
  });
  const recipientBlockerMessage =
    preflightBlockerText(
      checkoutPreflight?.blocking_errors?.find((b) =>
        b.code.startsWith('RECIPIENT_')
      ),
      t
    );

  const showTaxAtCheckoutNotice =
    checkoutPreflight?.tax_notice === 'calculated_at_checkout';

  // Store pickup is offered only when every seller group supports it.
  const preflightGroups = checkoutPreflight?.groups ?? [];
  const ageConfirmationRequired = checkoutPreflight?.requires_age_confirmation === true;
  const cookedFoodAsapOnly = checkoutPreflight?.schedule_allowed === false;
  const cookedFoodClosedBlocker =
    checkoutPreflight?.blocking_errors?.find(
      (b) => b.code === 'COOKED_FOOD_STORE_CLOSED'
    ) ?? null;
  const cookedFoodClosedMessage = cookedFoodClosedBlocker?.message ?? null;
  const cookedFoodMoMoPayAfterConfirm =
    checkoutPreflight?.pay_after_merchant_confirm_eligible === true;
  const payAfterVariant = payAfterCopyVariantForPreflight(checkoutPreflight);

  useEffect(() => {
    if (cookedFoodAsapOnly) setDeliveryWindow(null);
  }, [cookedFoodAsapOnly]);

  useEffect(() => {
    if (linkedPaymentPhoneId) return;
    const id = checkoutPreflight?.suggested_payment_phone_id;
    if (!id) return;
    setLinkedPaymentPhoneId(id);
    setLinkedPaymentPhoneE164(
      checkoutPreflight?.suggested_payment_phone ?? null
    );
  }, [
    checkoutPreflight?.suggested_payment_phone,
    checkoutPreflight?.suggested_payment_phone_id,
    linkedPaymentPhoneId,
  ]);

  const pickupEligible =
    preflightGroups.length > 0 &&
    preflightGroups.every((g) => g.pickup_eligible === true);
  const cashOnlyMarket = checkoutPreflight?.cash_only_market === true;
  const hasActiveOnlineRail = checkoutPreflight?.has_active_online_rail !== false;
  const cashAtPickupEligible = checkoutPreflight?.cash_at_pickup_eligible === true;
  const firstPreflightGroup = checkoutPreflight?.groups?.[0];
  const checkoutPayOnDeliveryAllowed =
    checkoutPreflight?.checkout_method === 'MOBILE_MONEY' &&
    checkoutPreflight?.diaspora?.is_diaspora !== true;
  const cashAtDeliveryEligible =
    checkoutPayOnDeliveryAllowed &&
    (checkoutPreflight?.cash_at_delivery_eligible ??
      firstPreflightGroup?.cash_at_delivery_eligible) === true;
  const cashAtDeliveryMaxExceeded =
    checkoutPreflight?.cash_at_delivery_max_exceeded === true ||
    firstPreflightGroup?.cash_at_delivery_max_exceeded === true;
  const cashAtDeliveryMaxOrderAmount =
    checkoutPreflight?.cash_at_delivery_max_order_amount ??
    firstPreflightGroup?.cash_at_delivery_max_order_amount ??
    null;
  const checkoutPayNowEnabled =
    (checkoutPreflight?.momo_pay_now_delivery_enabled ??
      firstPreflightGroup?.momo_pay_now_delivery_enabled) === true;
  const cashAtDeliveryActive =
    fulfillment === 'delivery' &&
    cashAtDeliveryEligible &&
    (selectedPaymentMethod === 'cash_at_delivery' ||
      (!checkoutPayNowEnabled && !cookedFoodMoMoPayAfterConfirm));
  const effectivePaymentMethod = resolveCheckoutPaymentMethodChoice({
    fulfillment,
    selected: selectedPaymentMethod,
    cashOnlyMarket,
    hasActiveOnlineRail,
    cashAtPickupEligible,
  });
  const cashAtPickupActive =
    checkoutPreflight?.cash_at_pickup_active === true ||
    (fulfillment === 'pickup' && effectivePaymentMethod === 'cash_at_pickup');
  const cashPickupBlocker = findCashPickupBlocker(
    checkoutPreflight?.blocking_errors
  );

  // In cash-only markets, auto-select Store Pickup and Cash at Pickup.
  useEffect(() => {
    if (!cashOnlyMarket) return;
    if (pickupEligible && fulfillment !== 'pickup') {
      setFulfillment('pickup');
      setRequiresFastDelivery(false);
      setDeliveryWindow(null);
    }
    if (selectedPaymentMethod !== 'cash_at_pickup') {
      setSelectedPaymentMethod('cash_at_pickup');
    }
  }, [cashOnlyMarket, pickupEligible, fulfillment, selectedPaymentMethod]);

  // Switching back to delivery resets payment method to online.
  useEffect(() => {
    if (fulfillment === 'delivery' && selectedPaymentMethod === 'cash_at_pickup') {
      setSelectedPaymentMethod('online');
    }
  }, [fulfillment, selectedPaymentMethod]);
  // Eat in / take out: every group is pickup-eligible and all lines are from a
  // restaurant location (server eat_in_eligible).
  const eatInAvailable =
    pickupEligible && preflightGroupsAllowEatIn(preflightGroups);

  const depositBreakdown = useMemo(() => {
    if (cookedFoodMoMoPayAfterConfirm || cookedFoodAsapOnly) return null;
    const withDeposit = preflightGroups.filter(
      (g) => g.deposit_required && (Number(g.deposit_amount) || 0) > 0
    );
    if (withDeposit.length === 0) return null;
    const depositAmount = withDeposit.reduce(
      (sum, g) => sum + (Number(g.deposit_amount) || 0),
      0
    );
    const amountDue = withDeposit.reduce(
      (sum, g) =>
        sum +
        (g.amount_due != null
          ? Number(g.amount_due)
          : Math.max(0, (Number(g.total) || 0) - (Number(g.deposit_amount) || 0))),
      0
    );
    return {
      depositAmount,
      amountDue,
      ...sharedDepositCopy(withDeposit),
    };
  }, [preflightGroups, cookedFoodMoMoPayAfterConfirm, cookedFoodAsapOnly]);

  // Reason-blind delivery availability (aggregated + per seller group).
  // Delivery stays offered whatever the default address or agent availability.
  // It is checked for the address the shopper selects, after delivery is chosen.
  const deliveryCheckStatus = deliveryAddressCheckStatus({
    isDelivery: fulfillment === 'delivery',
    addressId: selectedAddressId,
    loading: checkoutPreflightLoading || addressCheckPending,
    availability: checkoutPreflight?.delivery_availability,
    coverage: deliveryCoverage,
    preflightLoaded: Boolean(checkoutPreflight),
  });
  const deliveryUnavailable = deliveryCheckStatus === 'unavailable';
  // #594: ASAP is out but a dedicated agent covers some slots: schedule only.
  const deliveryScheduledOnly =
    fulfillment === 'delivery' && deliveryCoverage.scheduledOnly;
  const coveredWindowSelected = isCoveredDeliveryWindow(
    deliveryWindow,
    deliveryCoverage.coveredSlots
  );
  const unavailableBusinessIds = useMemo(
    () =>
      deliveryCoverage.scheduledOnly
        ? new Set<string>()
        : new Set(
            preflightGroups
              .filter((g) => g.delivery_availability?.available === false)
              .map((g) => g.business_id)
          ),
    [preflightGroups, deliveryCoverage.scheduledOnly]
  );

  // Fast delivery is an ASAP upgrade; it does not apply to scheduled-only delivery.
  useEffect(() => {
    if (deliveryScheduledOnly) setRequiresFastDelivery(false);
  }, [deliveryScheduledOnly]);

  // MoMo delivery with the market flag off must be PAD — createOrder rejects pay_now.
  const paymentTiming = resolveCheckoutPaymentTiming({
    fulfillment,
    checkoutMethod: checkoutPreflight?.checkout_method,
    isDiaspora: checkoutPreflight?.diaspora?.is_diaspora === true,
    payAfterConfirm: cookedFoodMoMoPayAfterConfirm,
    momoPayNowDeliveryEnabled:
      checkoutPreflight?.momo_pay_now_delivery_enabled ??
      checkoutPreflight?.groups?.[0]?.momo_pay_now_delivery_enabled,
  });

  // Only query fast delivery config when we have a real address selection.
  // Avoid defaulting to an arbitrary country/state which can incorrectly surface the UI.
  const userCountry = selectedAddress?.country?.trim() ?? '';
  const userState = selectedAddress?.state?.trim() ?? '';

  const { config: fastDeliveryConfig, isEnabledForLocation } =
    useFastDeliveryConfig(userCountry, userState);

  // State for per-business delivery fees
  const { getCartByBusiness } = useCart();
  const apiClient = useApiClient();
  const [businessDeliveryFees, setBusinessDeliveryFees] = useState<
    Map<string, BusinessDeliveryFee>
  >(new Map());

  // Fetch delivery fees for each business group
  useEffect(() => {
    const fetchBusinessDeliveryFees = async () => {
      if (
        fulfillment === 'pickup' ||
        !selectedAddressId ||
        cartItems.length === 0 ||
        !apiClient
      ) {
        setBusinessDeliveryFees(new Map());
        return;
      }

      const cartByBusiness = getCartByBusiness();
      const feesMap = new Map<string, BusinessDeliveryFee>();

      // Initialize loading state for all businesses
      cartByBusiness.forEach((items, businessId) => {
        feesMap.set(businessId, {
          businessId,
          deliveryFee: null,
          loading: true,
          error: null,
        });
      });
      setBusinessDeliveryFees(new Map(feesMap));

      const businessEntries = Array.from(cartByBusiness.entries());
      const firstBizId = businessEntries[0]?.[0];

      // Fetch delivery fee for each business (using first item from each business)
      const fetchPromises = businessEntries.map(
        async ([businessId, items]) => {
          const firstItem = items[0];
          if (!firstItem) return;

          try {
            const params = new URLSearchParams();
            params.append('addressId', selectedAddressId);
            const groupSubtotal = items.reduce(
              (sum, item) => sum + item.itemData.price * item.quantity,
              0
            );
            if (groupSubtotal > 0) {
              params.append('subtotal', String(groupSubtotal));
            }
            if (requiresFastDelivery) {
              params.append('requiresFastDelivery', 'true');
            }

            const url = `/orders/item/${firstItem.inventoryItemId}/deliveryFee?${params.toString()}`;
            const response = await apiClient.get(url);

            if (response.data.success) {
              const d = response.data;
              const isFirstClient = !!d.isFirstOrderClient;
              const baseBefore = Number(d.baseDeliveryFeeBeforeDiscount) || 0;
              const perKm = Number(d.perKmDeliveryFee) || 0;
              const fullNoPromo = baseBefore + perKm;
              const apiPayable = Number(d.deliveryFee) || 0;
              let payable = apiPayable;
              if (isFirstClient && businessId !== firstBizId) {
                payable = fullNoPromo;
              }
              const discountAmount =
                businessId === firstBizId
                  ? Number(d.firstOrderBaseDeliveryDiscountAmount) || 0
                  : 0;
              feesMap.set(businessId, {
                businessId,
                deliveryFee: payable,
                loading: false,
                error: null,
                isFirstOrderClient: isFirstClient,
                firstOrderBaseDeliveryDiscountAmount: discountAmount,
                fullDeliveryFeeWithoutPromo:
                  businessId === firstBizId &&
                  isFirstClient &&
                  discountAmount > 0 &&
                  d.deliveryFeeWaived !== true
                    ? fullNoPromo
                    : undefined,
                deliveryFeeWaived: d.deliveryFeeWaived === true,
                deliveryFeeBeforeWaiver:
                  d.deliveryFeeBeforeWaiver != null
                    ? Number(d.deliveryFeeBeforeWaiver)
                    : null,
              });
            } else {
              feesMap.set(businessId, {
                businessId,
                deliveryFee: null,
                loading: false,
                error: response.data.message || 'Failed to fetch delivery fee',
              });
            }
          } catch (err: any) {
            feesMap.set(businessId, {
              businessId,
              deliveryFee: null,
              loading: false,
              error:
                err.response?.data?.error ||
                err.message ||
                'Failed to fetch delivery fee',
            });
          }
        }
      );

      await Promise.all(fetchPromises);
      setBusinessDeliveryFees(new Map(feesMap));
    };

    fetchBusinessDeliveryFees();
  }, [
    fulfillment,
    selectedAddressId,
    cartItems,
    requiresFastDelivery,
    apiClient,
    getCartByBusiness,
  ]);

  // Leaving pickup mode (or losing eligibility) falls back to delivery.
  useEffect(() => {
    if (fulfillment === 'pickup' && checkoutPreflight && !pickupEligible) {
      setFulfillment('delivery');
    }
  }, [checkoutPreflight, fulfillment, pickupEligible]);

  // Delivery availability funnel analytics (reason-blind):
  // unavailable shown -> switched to pickup -> pickup order created.
  const { trackSiteEvent } = useTrackSiteEvent();
  const unavailableTrackedRef = useRef(false);
  useEffect(() => {
    if (deliveryUnavailable && !unavailableTrackedRef.current) {
      unavailableTrackedRef.current = true;
      trackSiteEvent({
        eventType: SITE_EVENT_CHECKOUT_DELIVERY_UNAVAILABLE_SHOWN,
        metadata: { checkout_mode: 'cart' },
      });
    }
  }, [deliveryUnavailable, trackSiteEvent]);

  const handleSwitchToPickup = useCallback(() => {
    if (deliveryUnavailable) {
      trackSiteEvent({
        eventType: SITE_EVENT_CHECKOUT_SWITCHED_TO_PICKUP,
        metadata: { checkout_mode: 'cart' },
      });
    }
    setFulfillment('pickup');
  }, [deliveryUnavailable, trackSiteEvent]);

  // Checkout hook
  const {
    createOrdersFromCart,
    loading: checkoutLoading,
    error: checkoutError,
  } = useCheckout();

  // Set default address when addresses load (prefer linked recipient address when diaspora)
  useEffect(() => {
    if (addresses.length === 0 || selectedAddressId) return;
    if (recipientActive && recipient.recipient_id) {
      const linkedId = recipient.address_id ?? null;
      if (linkedId && addresses.some((addr) => addr.address.id === linkedId)) {
        setSelectedAddressId(linkedId);
        return;
      }
      // Saved recipient without a usable linked address — wait for an explicit pick.
      return;
    }
    const primaryAddress = addresses.find((addr) => addr.address.is_primary);
    setSelectedAddressId(
      primaryAddress?.address.id || addresses[0].address.id
    );
  }, [
    addresses,
    selectedAddressId,
    recipientActive,
    recipient.recipient_id,
    recipient.address_id,
  ]);

  const handleRecipientChange = useCallback(
    (next: RecipientDraft & { recipient_id?: string }) => {
      setRecipient(next);
      const linkedId = next.address_id ?? null;
      if (
        linkedId &&
        addresses.some((addr) => addr.address.id === linkedId)
      ) {
        setSelectedAddressId(linkedId);
        return;
      }
      if (next.recipient_id) {
        // Switching recipients without a usable linked address — clear so user picks.
        setSelectedAddressId('');
      }
    },
    [addresses]
  );

  const handleDeliveryAddressChange = useCallback(
    (addressId: string) => {
      setSelectedAddressId(addressId);
      if (!recipientActive || !recipient.recipient_id || !addressId) return;
      void updateRecipientMutation
        .mutateAsync({
          id: recipient.recipient_id,
          data: { address_id: addressId },
        })
        .catch((error) => {
          console.error('Failed to link address to recipient:', error);
        });
    },
    [recipientActive, recipient.recipient_id, updateRecipientMutation]
  );

  // Redirect if cart is empty
  useEffect(() => {
    if (cartItems.length === 0 && !isCheckoutInProgress) {
      navigate('/cart');
    }
  }, [cartItems.length, navigate, isCheckoutInProgress]);

  // Get currency from cart items (all items should have the same currency)
  const cartCurrency = cartItems.length > 0 ? cartItems[0].itemData.currency : 'USD';
  
  const formatCurrency = (amount: number, currency: string = cartCurrency) => {
    return formatMoney(amount, currency);
  };

  // Merchant-currency total for the payer FX line. Preflight is authoritative;
  // the cart subtotal is only a fallback while preflight is still resolving.
  // Preflight is authoritative. While it loads, show no amount rather than the
  // raw item price, which leaves out fees and taxes.
  const merchantTotal =
    preflightGroups.length > 0
      ? preflightGroups.reduce((sum, g) => sum + (g.total ?? 0), 0)
      : null;

  const cartNeedsPhone =
    checkoutPreflight?.checkout_method === 'MOBILE_MONEY' &&
    !cashAtPickupActive &&
    !(paymentTiming === 'pay_now' && checkoutPreflight?.can_pay_with_wallet === true);
  const cartHasPaymentPhone = Boolean(
    linkedPaymentPhoneId || checkoutPreflight?.suggested_payment_phone_id || savedCheckoutPhone
  );
  const showInlineCheckoutPhone =
    serverPhoneRequired ||
    (cartNeedsPhone &&
      Boolean(profile) &&
      !savedCheckoutPhone &&
      (!String(profile?.phone_number || '').trim() || !cartHasPaymentPhone));

  const handleSubmit = async () => {
    if (cartItems.length === 0) return;
    if (placingOrderRef.current) return;
    const isPickup = fulfillment === 'pickup';
    if (!isPickup && !selectedAddressId) return;
    if (!isPickup && deliveryAddressCheckBlocks(deliveryCheckStatus)) return;
    if (!isPickup && deliveryScheduledOnly && !coveredWindowSelected) return;

    if (
      cartNeedsPhone &&
      (!cartHasPaymentPhone ||
        (!String(profile?.phone_number || '').trim() && !savedCheckoutPhoneRef.current))
    ) {
      setServerPhoneRequired(true);
      setMomoPhoneError(localizedPurchasePhoneMessage(i18n?.language, t));
      setTimeout(focusInlineCheckoutPhone, 0);
      return;
    }
    setMomoPhoneError(null);

    // A recipient with no phone cannot be reached or verified at handover.
    if (recipientIncomplete) {
      return;
    }

    placingOrderRef.current = true;
    setIsCheckoutInProgress(true); // Set flag before checkout

    try {
      const paymentPhoneId =
        linkedPaymentPhoneId ||
        checkoutPreflight?.suggested_payment_phone_id ||
        savedCheckoutPhone?.linked?.id ||
        undefined;
      const fastDeliveryFee = requiresFastDelivery
        ? fastDeliveryConfig?.fee || 0
        : 0;
      const uniqueBusinessCount = new Set(cartItems.map((c) => c.businessId)).size;
      const discountCodeToApply =
        uniqueBusinessCount === 1 ? appliedDiscountCode || undefined : undefined;

      const orders = await createOrdersFromCart(
        cartItems,
        isPickup ? null : selectedAddressId,
        savedCheckoutPhone?.e164,
        undefined, // specialInstructions removed
        discountCodeToApply,
        isPickup ? false : requiresFastDelivery,
        fastDeliveryFee,
        cashAtDeliveryActive ? 'pay_at_delivery' : paymentTiming,
        deliveryWindow && !cookedFoodAsapOnly
          ? {
              slot_id: deliveryWindow.slot_id,
              preferred_date: deliveryWindow.preferred_date,
              special_instructions: deliveryWindow.special_instructions,
            }
          : undefined,
        fulfillment,
        {
          payerCountry: diaspora?.payer_country ?? undefined,
          sendingToSomeoneElse: recipientActive,
          recipient: recipientPayload,
        },
        paymentPhoneId,
        eatIn && isPickup && eatInAvailable,
        ageConfirmationRequired && ageConfirmed,
        isPickup
          ? effectivePaymentMethod
          : cashAtDeliveryActive
          ? 'cash_at_delivery'
          : 'online'
      );

      if (isPickup) {
        trackSiteEvent({
          eventType: SITE_EVENT_CHECKOUT_ORDER_CREATED_PICKUP,
          metadata: { checkout_mode: 'cart', order_count: orders.length },
        });
      }

      const isCashSubmit =
        (isPickup && effectivePaymentMethod === 'cash_at_pickup') ||
        cashAtDeliveryActive;
      if (!isCashSubmit) {
        // Stripe-currency single order: redirect to hosted Checkout.
        const redirected = await maybeRedirectToStripeCheckout(orders);
        if (redirected) return;
      }

      // Navigate on the create response (authoritative), not the possibly stale preflight.
      const createdPayAfter = resolveCreatedPayAfter(orders);
      const momoAwaiting =
        !isCashSubmit &&
        checkoutPreflight?.checkout_method === 'MOBILE_MONEY' &&
        !createdPayAfter &&
        paymentTiming === 'pay_now' &&
        orders.some(
          (o) =>
            o.payment_status !== 'paid' &&
            (o as { payment_source?: string }).payment_source !== 'wallet'
        );
      if (momoAwaiting) {
        const phoneE164 = (
          linkedPaymentPhoneE164 ||
          checkoutPreflight?.suggested_payment_phone ||
          profile?.phone_number ||
          savedCheckoutPhone?.e164 ||
          ''
        ).trim();
        navigate(
          buildMomoAwaitingPaymentTo({
            orderIds: orders.map((o) => o.id),
            phoneE164,
            source: 'checkout',
            orderNumbers: orders.map((o) => o.order_number),
            confirmationState: {
              orders,
              multipleOrders: orders.length > 1,
              pay_after_merchant_confirm: createdPayAfter,
              pay_after_variant: payAfterVariant,
            },
          })
        );
        return;
      }

      // Navigate to order confirmation
      navigate('/orders/confirmation', {
        state: {
          orders: orders,
          multipleOrders: orders.length > 1,
          pay_after_merchant_confirm: createdPayAfter,
              pay_after_variant: payAfterVariant,
        },
      });
    } catch (error) {
      console.error('Checkout error:', error);
      if (isPhoneRequiredError(error)) {
        setServerPhoneRequired(true);
        setMomoPhoneError(localizedPurchasePhoneMessage(i18n?.language, t));
        setTimeout(focusInlineCheckoutPhone, 0);
      }
      // #594: coverage can vanish between preflight and create; refresh so the
      // page shows the current options (usually the unavailable copy).
      if (isDeliveryUnavailableError(error)) {
        setDeliveryWindow(null);
        setPreflightRefreshKey((key) => key + 1);
      }
      placingOrderRef.current = false;
      setIsCheckoutInProgress(false); // Reset flag on error
    }
  };

  const maybeRedirectToStripeCheckout = async (
    orders: { checkout_url?: string }[]
  ): Promise<boolean> => {
    // The backend creates the Checkout session for Stripe-rail orders and
    // returns its URL (with the wallet account_id bound so the webhook can
    // credit + finalize the order). Multi-order carts are out of scope.
    if (orders.length !== 1) return false;
    const checkoutUrl = orders[0]?.checkout_url;
    if (!checkoutUrl) return false;
    window.location.href = checkoutUrl;
    return true;
  };

  const handleBack = () => {
    navigate('/cart');
  };

  const phoneContinueRef = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    phoneContinueRef.current = handleSubmit;
  });
  useEffect(() => {
    if (!phoneContinuePending) return;
    setPhoneContinuePending(false);
    void phoneContinueRef.current?.();
  }, [phoneContinuePending]);

  // Address Dialog Handlers
  const handleOpenAddressDialog = () => {
    if (diasporaNeedsRecipientAddress && diaspora?.fulfillment_country) {
      setAddressFormData((prev) => ({
        ...prev,
        country: diaspora.fulfillment_country ?? prev.country,
      }));
    }
    setAddressDialogOpen(true);
  };

  const handleCloseAddressDialog = () => {
    setAddressDialogOpen(false);
    setAddressFormData({
      address_line_1: '',
      address_line_2: '',
      city: '',
      state: '',
      postal_code: '',
      country: '',
      address_type: 'home',
      is_primary: false,
    });
  };

  const handleAddressSubmit = async () => {
    try {
      // Ensure all required fields have default values
      const addressData = {
        address_line_1: addressFormData.address_line_1 || '',
        address_line_2: addressFormData.address_line_2 || '',
        city: addressFormData.city || '',
        state: addressFormData.state || '',
        postal_code: addressFormData.postal_code || '',
        country: addressFormData.country || '',
        address_type: addressFormData.address_type || 'home',
        is_primary: addressFormData.is_primary || false,
        latitude: addressFormData.latitude,
        longitude: addressFormData.longitude,
      };
      await addAddress(addressData);
      handleCloseAddressDialog();
    } catch (error) {
      console.error('Error adding address:', error);
    }
  };

  if (cartItems.length === 0) {
    return <CheckoutPageSkeleton />;
  }

  return (
    <Box
      sx={{
        bgcolor: 'grey.50',
        minHeight: '100vh',
        // Add extra bottom padding on mobile for clients to account for bottom nav (64px) + button space + extra spacing
        pb:
          isMobile && profile?.client
            ? { xs: '180px', md: 4 } // Increased to ensure button is fully visible
            : isMobile
              ? { xs: 20, md: 4 }
              : 4,
      }}
    >
      <Container
        maxWidth="xl"
        sx={{ py: { xs: 2, md: 4 }, px: { xs: 0, sm: 2 } }}
      >
        {/* Header */}
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
        <IconButton onClick={handleBack} sx={{ mr: 2 }}>
          <ArrowBack />
        </IconButton>
        <Typography variant="h4" component="h1">
          {t('checkout.title', 'Checkout')}
        </Typography>
      </Box>

      {/* Progress Stepper */}
      <CheckoutProgressStepper activeStep={1} />

      <Grid container spacing={3}>
        {/* Main Content */}
        <Grid size={{ xs: 12, lg: 8 }}>
          {checkoutPreflight?.blocking_errors?.some(
              (b) => b.code === 'MERCHANT_PAUSED' || b.code === 'MERCHANT_NOT_ACCEPTING_ORDERS'
            ) ? (
          <Alert severity="warning" sx={{ mb: 2 }} data-testid="checkout-merchant-paused">
            {preflightBlockerText(
              checkoutPreflight?.blocking_errors?.find(
                (b) => b.code === 'MERCHANT_PAUSED' || b.code === 'MERCHANT_NOT_ACCEPTING_ORDERS'
              ),
              t
            )}
          </Alert>
          ) : null}

          <DiasporaCheckoutBanner
            payerCountry={diaspora?.payer_country}
            fulfillmentCountry={
              diaspora?.fulfillment_country ||
              selectedAddress?.country ||
              preflightGroups[0]?.seller_country
            }
            crossBorder={crossBorderCheckout}
            sendingToSomeoneElse={recipientActive}
            recipientRequired={recipientRequired}
            onSendingToSomeoneElseChange={setSendingToSomeoneElse}
            disabled={checkoutLoading || isCheckoutInProgress}
          />

          {recipientActive && (
            <RecipientDetailsSection
              recipient={recipient}
              onChange={handleRecipientChange}
              fulfillmentCountry={
                diaspora?.fulfillment_country ||
                selectedAddress?.country ||
                preflightGroups[0]?.seller_country
              }
              errorMessage={recipientBlockerMessage}
              disabled={checkoutLoading || isCheckoutInProgress}
            />
          )}

          {/* Delivery Information */}
          <Card sx={{ mb: 3 }}>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 3 }}>
                {t('checkout.deliveryInformation', 'Delivery Information')}
              </Typography>

              {/* Fulfillment method (pickup offered when all sellers support it) */}
              {eatInAvailable ? (
                <Box sx={{ mb: 3 }}>
                  <Typography variant="subtitle1" sx={{ mb: 1 }}>
                    {t('checkout.fulfillmentTitle', 'How do you want to receive your order?')}
                  </Typography>
                  <FoodServiceChoice
                    value={
                      fulfillment === 'delivery' ? 'delivery' : eatIn ? 'eat_in' : 'take_out'
                    }
                    showDelivery
                    disabled={checkoutLoading}
                    onChange={(value) => {
                      if (value === 'delivery') {
                        setFulfillment('delivery');
                        setEatIn(false);
                        return;
                      }
                      setFulfillment('pickup');
                      setEatIn(value === 'eat_in');
                    }}
                  />
                </Box>
              ) : null}

              {pickupEligible && !eatInAvailable && (
                <Box sx={{ mb: 3 }}>
                  <Typography variant="subtitle1" sx={{ mb: 1 }}>
                    {t('checkout.fulfillmentTitle', 'How do you want to receive your order?')}
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    <Button
                      variant={fulfillment === 'delivery' ? 'contained' : 'outlined'}
                      onClick={() => setFulfillment('delivery')}
                      disabled={checkoutLoading}
                    >
                      {t('checkout.fulfillmentDelivery', 'Delivery')}
                    </Button>
                    <Button
                      variant={fulfillment === 'pickup' ? 'contained' : 'outlined'}
                      onClick={handleSwitchToPickup}
                      disabled={checkoutLoading}
                    >
                      {t('checkout.fulfillmentPickup', 'Store pickup')}
                    </Button>
                  </Stack>
                  {fulfillment === 'pickup' && (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'block', mt: 1 }}
                    >
                      {t(
                        'checkout.pickupNotice',
                        'No delivery fee. Collect your order at each store once it is ready.'
                      )}
                    </Typography>
                  )}
                </Box>
              )}

              {fulfillment === 'delivery' && (
                <>
                  {/* Address Selection */}
                  <Box sx={{ mb: 3 }} ref={deliveryAddressPickerRef}>
                    <Typography variant="subtitle1" sx={{ mb: 2 }}>
                      {diasporaNeedsRecipientAddress
                        ? t(
                            'diaspora.recipientAddress',
                            'Recipient address'
                          )
                        : t('checkout.deliveryAddress', 'Delivery Address')}
                    </Typography>
                    {diasporaNeedsRecipientAddress ? (
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        {t(
                          'diaspora.recipientAddressHelp',
                          'Enter the address where the recipient will receive this order. We share it with the delivery agent.'
                        )}
                      </Typography>
                    ) : null}

                    {addressesLoading ? (
                      <Skeleton variant="rectangular" height={56} />
                    ) : selectableAddresses.length === 0 ? (
                      <DeliveryAddressEmptyState
                        status={currentLocationStatus}
                        allowCurrentLocation={!diasporaNeedsRecipientAddress}
                        title={
                          diasporaNeedsRecipientAddress
                            ? t(
                                'diaspora.recipientAddressEmpty',
                                'Add the recipient’s delivery address in the destination country.'
                              )
                            : undefined
                        }
                        hint={
                          diasporaNeedsRecipientAddress
                            ? t(
                                'diaspora.recipientAddressHelp',
                                'Enter the address where the recipient will receive this order. We share it with the delivery agent.'
                              )
                            : undefined
                        }
                        addLabel={
                          diasporaNeedsRecipientAddress
                            ? t(
                                'diaspora.addRecipientAddress',
                                'Add recipient address'
                              )
                            : undefined
                        }
                        onUseCurrentLocation={() => void applyCurrentLocation()}
                        onAddAddress={handleOpenAddressDialog}
                      />
                    ) : (
                      <FormControl fullWidth>
                        <InputLabel>
                          {t('checkout.selectAddress', 'Select Address')}
                        </InputLabel>
                        <Select
                          value={selectedAddressId}
                          onChange={(e) =>
                            handleDeliveryAddressChange(String(e.target.value))
                          }
                          label={t('checkout.selectAddress', 'Select Address')}
                        >
                          {selectableAddresses.map((addr) => (
                            <MenuItem key={addr.address.id} value={addr.address.id}>
                              <Box>
                                <Typography variant="body2">
                                  {addr.address.address_line_1}
                                </Typography>
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                >
                                  {addr.address.city}, {addr.address.state}{' '}
                                  {addr.address.postal_code}
                                </Typography>
                              </Box>
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    )}

                    {selectableAddresses.length > 0 ? (
                      <>
                        {diasporaNeedsRecipientAddress ? null : (
                        <Button
                          variant="outlined"
                          startIcon={<MyLocation />}
                          onClick={() => void applyCurrentLocation()}
                          disabled={currentLocationStatus === 'resolving'}
                          sx={{ mt: 1, mr: 1 }}
                        >
                          {currentLocationStatus === 'resolving'
                            ? t(
                                'orders.currentLocationResolving',
                                'Finding your current location…'
                              )
                            : t(
                                'orders.useCurrentLocation',
                                'Use my current location'
                              )}
                        </Button>
                        )}
                        <Button
                          variant="outlined"
                          onClick={handleOpenAddressDialog}
                          sx={{ mt: 1 }}
                        >
                          {diasporaNeedsRecipientAddress
                            ? t(
                                'diaspora.addRecipientAddress',
                                'Add recipient address'
                              )
                            : t('checkout.addNewAddress', 'Add New Address')}
                        </Button>
                      </>
                    ) : null}
                    {!diasporaNeedsRecipientAddress &&
                    (currentLocationStatus === 'denied' ||
                    currentLocationStatus === 'failed') ? (
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                        {currentLocationStatus === 'denied'
                          ? t(
                              'orders.currentLocationDenied',
                              'Location access was denied'
                            )
                          : t(
                              'orders.currentLocationFailed',
                              'Could not use your current location. Add an address instead.'
                            )}
                      </Typography>
                    ) : null}
                  </Box>

                  <DeliveryAddressCheckNotice
                    status={deliveryCheckStatus}
                    category={checkoutPreflight?.delivery_availability?.unavailable_category}
                    pickupAvailable={pickupEligible}
                    onChangeAddress={() => {
                      const node = deliveryAddressPickerRef.current;
                      node?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      node?.querySelector<HTMLElement>('[role="combobox"], button')?.focus();
                    }}
                    onSwitchToPickup={handleSwitchToPickup}
                  />

                  {/* Fast Delivery Option */}
                  {!deliveryScheduledOnly &&
                    isEnabledForLocation(userCountry, userState) &&
                    fastDeliveryConfig && (
                      <FastDeliveryOption
                        config={fastDeliveryConfig}
                        selected={requiresFastDelivery}
                        onToggle={setRequiresFastDelivery}
                        formatCurrency={formatCurrency}
                      />
                    )}

                  {/* Delivery Time Window — cooked food is ASAP-only */}
                  {cookedFoodMoMoPayAfterConfirm ? <PayAfterConfirmExplainer /> : null}
                  {cookedFoodAsapOnly ? (
                    <CookedFoodClosedAlert
                      sx={{ mb: 2 }}
                      message={cookedFoodClosedMessage}
                      details={cookedFoodClosedBlocker?.details}
                      openMessage={t(
                        cookedFoodMoMoPayAfterConfirm
                          ? payAfterVariant === 'cooked'
                            ? 'orders.deliveryTimeWindow.cookedFoodAsapPayAfterConfirm'
                            : 'orders.deliveryTimeWindow.storeAsapPayAfterConfirm'
                          : 'orders.deliveryTimeWindow.cookedFoodAsapOnly',
                        cookedFoodMoMoPayAfterConfirm
                          ? payAfterVariant === 'cooked'
                            ? 'We’ll start preparing once the kitchen confirms and receives your payment.'
                            : 'The store will confirm your order first. We’ll then ask you to pay.'
                          : 'We’ll start preparing when the kitchen confirms.'
                      )}
                    />
                  ) : deliveryScheduledOnly ? (
                    <CoveredDeliverySlotPicker
                      slots={deliveryCoverage.coveredSlots}
                      value={deliveryWindow}
                      onChange={handleDeliveryWindowChange}
                      disabled={checkoutLoading}
                    />
                  ) : (
                    <DeliveryTimeWindowSelector
                      countryCode={selectedAddress?.country || 'GA'}
                      stateCode={selectedAddress?.state}
                      onChange={handleDeliveryWindowChange}
                      isFastDelivery={requiresFastDelivery}
                      loading={checkoutLoading}
                      businessLocationId={cartItems[0]?.businessLocationId}
                    />
                  )}
                </>
              )}

              {fulfillment === 'pickup' && (
                <Box sx={{ mb: 1 }}>
                  <Typography variant="subtitle1" sx={{ mb: 2 }}>
                    {t(
                      'orders.deliveryTimeWindow.pickupTimeTitle',
                      'When will you pick up your order?'
                    )}
                  </Typography>
                  {cookedFoodAsapOnly ? (
                    <CookedFoodClosedAlert
                      message={cookedFoodClosedMessage}
                      details={cookedFoodClosedBlocker?.details}
                      openMessage={t(
                        cookedFoodMoMoPayAfterConfirm
                          ? payAfterVariant === 'cooked'
                            ? 'orders.deliveryTimeWindow.cookedFoodAsapPayAfterConfirm'
                            : 'orders.deliveryTimeWindow.storeAsapPayAfterConfirm'
                          : 'orders.deliveryTimeWindow.cookedFoodAsapOnlyPickup',
                        cookedFoodMoMoPayAfterConfirm
                          ? payAfterVariant === 'cooked'
                            ? 'We’ll start preparing once the kitchen confirms and receives your payment.'
                            : 'The store will confirm your order first. We’ll then ask you to pay.'
                          : 'Pick up as soon as the kitchen marks it ready.'
                      )}
                    />
                  ) : (
                    <DeliveryTimeWindowSelector
                      countryCode={preflightGroups[0]?.seller_country || 'GA'}
                      stateCode={preflightGroups[0]?.seller_state}
                      onChange={handleDeliveryWindowChange}
                      loading={checkoutLoading}
                      shouldFetchNextAvailable={true}
                      fulfillment="pickup"
                      businessLocationId={
                        preflightGroups[0]?.business_location_id ||
                        cartItems[0]?.businessLocationId
                      }
                    />
                  )}
                </Box>
              )}
            </CardContent>
          </Card>

          {/* Payment Information */}
          <Card>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 3 }}>
                {t('checkout.paymentInformation', 'Payment Information')}
              </Typography>

              {/* Cash at Delivery / Online selector on Delivery when internal agent available */}
              {fulfillment === 'delivery' && checkoutPayOnDeliveryAllowed ? (
                <CashAtDeliveryPaymentSelector
                  alwaysShow
                  payNowEnabled={checkoutPayNowEnabled}
                  payAfterConfirm={cookedFoodMoMoPayAfterConfirm}
                  value={cashAtDeliveryActive ? 'cash_at_delivery' : 'online'}
                  onChange={setSelectedPaymentMethod}
                  eligible={cashAtDeliveryEligible}
                  maxExceeded={cashAtDeliveryMaxExceeded}
                  maxOrderAmount={cashAtDeliveryMaxOrderAmount}
                  currency={preflightGroups[0]?.currency}
                  hasActiveOnlineRail={hasActiveOnlineRail}
                  onlineMethod={checkoutPreflight?.checkout_method}
                  disabled={checkoutLoading || isCheckoutInProgress}
                />
              ) : null}

              {/* Cash at Pickup / Online selector on Store Pickup & Eat-In */}
              {fulfillment === 'pickup' && (cashAtPickupEligible || cashOnlyMarket || cashPickupBlocker) ? (
                <CashAtPickupPaymentSelector
                  value={effectivePaymentMethod}
                  onChange={setSelectedPaymentMethod}
                  hasActiveOnlineRail={hasActiveOnlineRail}
                  cashOnlyMarket={cashOnlyMarket}
                  cashAtPickupEligible={cashAtPickupEligible}
                  onlineMethod={checkoutPreflight?.checkout_method}
                  maxCashOrderAmount={checkoutPreflight?.max_cash_order_amount}
                  currency={preflightGroups[0]?.currency}
                  formatCurrency={formatCurrency}
                  blocker={cashPickupBlocker}
                  disabled={checkoutLoading || isCheckoutInProgress}
                  onSwitchToPickup={handleSwitchToPickup}
                />
              ) : cashPickupBlocker ? (
                <CashAtPickupPaymentSelector
                  value="online"
                  onChange={setSelectedPaymentMethod}
                  hasActiveOnlineRail={hasActiveOnlineRail}
                  cashOnlyMarket={cashOnlyMarket}
                  cashAtPickupEligible={false}
                  onlineMethod={checkoutPreflight?.checkout_method}
                  blocker={cashPickupBlocker}
                  disabled={checkoutLoading || isCheckoutInProgress}
                  onSwitchToPickup={handleSwitchToPickup}
                />
              ) : checkoutPreflight?.checkout_method ? (
                <Box sx={{ mb: 3 }}>
                  <Typography variant="subtitle2" sx={{ mb: 1.5, color: 'text.secondary' }}>
                    {t('checkout.paymentMethod', 'Payment method')}
                  </Typography>
                  <Card
                    variant="outlined"
                    sx={{
                      p: 2,
                      bgcolor: 'grey.50',
                      borderColor: 'grey.300',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 2,
                    }}
                  >
                    <Box
                      sx={{
                        width: 48,
                        height: 48,
                        bgcolor: 'warning.light',
                        borderRadius: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Typography variant="h6" fontWeight="bold">
                        {checkoutPreflight.checkout_method === 'MOBILE_MONEY' ? 'MoMo' : 'Card'}
                      </Typography>
                    </Box>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="body1" fontWeight={600}>
                        {checkoutPreflight.checkout_method === 'MOBILE_MONEY'
                          ? t('checkout.cashAtPickup.mobileMoneyLabel', 'Mobile Money payment')
                          : t('checkout.stripeMethod', 'Credit or Debit Card')}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {t('checkout.basedOnYourCountry', 'Based on your country')}
                      </Typography>
                    </Box>
                    <Lock sx={{ color: 'action.disabled', fontSize: 20 }} />
                  </Card>
                </Box>
              ) : null}

              {/* Mobile Payment Method - MoMo only (hidden when Cash at Pickup is selected) */}
              {!showInlineCheckoutPhone && !cashAtPickupActive && checkoutPreflight?.checkout_method === 'MOBILE_MONEY' && (
                <ClientMobileMoneyPhoneSection
                  variant="checkout"
                  requireLinkedPhone
                  profilePhone={profile?.phone_number}
                  profileCountry={
                    preflightGroups.find((group) => group.seller_country)
                      ?.seller_country
                  }
                  selectedPhoneId={
                    linkedPaymentPhoneId ||
                    checkoutPreflight?.suggested_payment_phone_id ||
                    null
                  }
                  onSelectedPhoneChange={(phone) => {
                    setLinkedPaymentPhoneId(phone?.id ?? null);
                    setLinkedPaymentPhoneE164(phone?.phone_e164 ?? null);
                    setMomoPhoneError(null);
                  }}
                />
              )}

              {/* Trust line: delivery only, where the buyer confirms receipt. */}
              {fulfillment === 'delivery' ? (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  mt: 3,
                  p: 2,
                  bgcolor: 'info.50',
                  borderRadius: 1,
                  border: '1px solid',
                  borderColor: 'info.200',
                }}
              >
                <Lock sx={{ color: 'info.main', fontSize: 20 }} />
                <Typography variant="caption" color="info.main">
                  {t(
                    'buyerProtection.marketing.headline',
                    'Your delivery isn’t done until you say so.'
                  )}
                </Typography>
              </Box>
              ) : null}
            </CardContent>
          </Card>
        </Grid>

        {/* Order Summary */}
        <Grid size={{ xs: 12, lg: 4 }}>
          <OrderSummary
            cartItems={cartItems}
            businessDeliveryFees={businessDeliveryFees}
            fulfillment={fulfillment}
            unavailableBusinessIds={unavailableBusinessIds}
            formatCurrency={formatCurrency}
            discountCodeDraft={discountCodeDraft}
            onDiscountCodeDraftChange={setDiscountCodeDraft}
            onApplyDiscountCode={() => void applyDiscountCode(discountCodeDraft)}
            onClearDiscountCode={() => {
              clearDiscountCode();
              setDiscountCodeDraft('');
            }}
            appliedDiscountCode={appliedDiscountCode}
            discountPercentage={discountPercentage}
            discountLoading={discountLoading}
            discountError={discountError}
            showTaxAtCheckoutNotice={showTaxAtCheckoutNotice}
            depositBreakdown={depositBreakdown}
            serviceFeeByBusinessId={Object.fromEntries(
              preflightGroups.map((group) => [
                group.business_id,
                cashAtPickupActive ? 0 : Number(group.service_fee) || 0,
              ])
            )}
            cashAtPickupActive={cashAtPickupActive}
            preflightSubtotalByBusinessId={Object.fromEntries(
              preflightGroups
                .filter((group) => group.subtotal != null)
                .map((group) => [group.business_id, Number(group.subtotal)])
            )}
          />

          {(crossBorderCheckout || sendingToSomeoneElse) && (
            <Box sx={{ px: 2 }}>
              <PayerChargeSummary
                estimate={diaspora?.payer_charge_estimate}
                merchantPriceLabel={
                  merchantTotal == null
                    ? null
                    : formatCurrency(merchantTotal, preflightGroups[0]?.currency)
                }
                recipientName={
                  recipientActive ? recipient.name : undefined
                }
              />
            </Box>
          )}

          <CheckoutDelayNotes groups={checkoutPreflight?.groups} sx={{ mb: 2 }} />

          {ageConfirmationRequired ? (
            <AlcoholAgeConfirm
              checked={ageConfirmed}
              onChange={setAgeConfirmed}
              disabled={checkoutLoading || isCheckoutInProgress}
            />
          ) : null}

          {showInlineCheckoutPhone && (
            <CheckoutInlinePhone
              defaultCountry={
                preflightGroups.find((group) => group.seller_country)?.seller_country ||
                profile?.country
              }
              profilePhone={profile?.phone_number}
              suggestedPhone={linkedPaymentPhoneE164 || checkoutPreflight?.suggested_payment_phone}
              disabled={checkoutLoading || isCheckoutInProgress}
              continueLabel="order"
              onSaved={async (phone) => {
                savedCheckoutPhoneRef.current = phone;
                setSavedCheckoutPhone(phone);
                setServerPhoneRequired(false);
                setMomoPhoneError(null);
                if (phone.linked) {
                  setLinkedPaymentPhoneId(phone.linked.id);
                  setLinkedPaymentPhoneE164(phone.linked.phone_e164);
                }
                try {
                  await refetchProfile();
                } catch {
                  // Keep using the number saved for this checkout.
                }
                if (
                  !recipientIncomplete &&
                  (!ageConfirmationRequired || ageConfirmed) &&
                  !cookedFoodClosedMessage &&
                  !cashPickupBlocker &&
                  checkoutPreflight?.can_proceed !== false
                ) {
                  setPhoneContinuePending(true);
                }
              }}
            />
          )}

          {/* Place Order Button */}
          <Button
            variant="contained"
            color="cta"
            fullWidth
            size="large"
            onClick={handleSubmit}
            disabled={
              checkoutLoading ||
              isCheckoutInProgress ||
              recipientIncomplete ||
              (ageConfirmationRequired && !ageConfirmed) ||
              Boolean(cookedFoodClosedMessage) ||
              Boolean(cashPickupBlocker) ||
              checkoutPreflight?.can_proceed === false ||
              (cartNeedsPhone &&
                (!cartHasPaymentPhone ||
                  (!String(profile?.phone_number || '').trim() && Boolean(profile) && !savedCheckoutPhone))) ||
              (fulfillment === 'delivery' &&
                (!selectedAddressId ||
                  deliveryAddressCheckBlocks(deliveryCheckStatus) ||
                  (deliveryScheduledOnly && !coveredWindowSelected)))
            }
            sx={{
              mt: 3,
              // Add extra bottom margin on mobile for clients to ensure visibility above bottom nav
              mb: isMobile && profile?.client ? 4 : 0,
            }}
          >
            {checkoutLoading || isCheckoutInProgress ? (
              <CircularProgress size={24} color="inherit" />
            ) : (
              t('checkout.placeOrder', 'Place Order')
            )}
          </Button>

          {(momoPhoneError || checkoutError) && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {momoPhoneError || checkoutError}
            </Alert>
          )}
        </Grid>
      </Grid>

      {/* Address Dialog */}
      <AddressDialog
        open={addressDialogOpen}
        onClose={handleCloseAddressDialog}
        onSave={handleAddressSubmit}
        addressData={addressFormData}
        onAddressChange={setAddressFormData}
      />

      {/* Placing order overlay with animation */}
      <PlacingOrderOverlay open={checkoutLoading || isCheckoutInProgress} />
      </Container>
    </Box>
  );
};

export default CheckoutPage;
