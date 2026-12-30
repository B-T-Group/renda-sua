import {
  CardGiftcard,
  CheckCircle,
  Home,
  Phone,
  Receipt,
  Schedule,
  StorefrontOutlined,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Divider,
  Grid,
  Stack,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import MissingEmailBanner from '../common/MissingEmailBanner';
import MissingEmailDialog from '../dialogs/MissingEmailDialog';
import { formatMoney } from '../../utils/money';
import { orderTaxTotal, orderTotalPaid } from '../../utils/orderTaxLines';

type PaymentSource =
  | 'wallet'
  | 'mobile_payment'
  | 'mobile_money'
  | 'credit_card';

interface OrderConfirmationOrder {
  id: string;
  order_number: string;
  total_amount: number;
  currency: string;
  current_status: string;
  created_at: string;
  payment_source?: PaymentSource;
  payment_timing?: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';
  service_fee?: number;
  pricing_version?: number | null;
  client_charged_total?: number | string | null;
  item_tax_amount?: number | string | null;
  commission_tax_amount?: number | string | null;
  service_fee_tax_amount?: number | string | null;
  tax_amount?: number | string | null;
  pay_after_merchant_confirm?: boolean | null;
  fulfillment_method?: 'delivery' | 'pickup' | 'shipping' | null;
  recipient_name?: string | null;
  is_third_party_recipient?: boolean | null;
  payment_transaction: {
    transaction_id: string | null;
    success: boolean;
    message: string;
    mode?: string;
  };
  database_transaction: {
    id: string;
    reference: string;
    status: string;
  } | null;
}

interface OrderConfirmationData {
  order?: OrderConfirmationOrder;
  orders?: OrderConfirmationOrder[];
  multipleOrders?: boolean;
  /** Passed from checkout when create response may omit the DB flag. */
  pay_after_merchant_confirm?: boolean;
  /** Wording for pay-after copy: 'cooked' (kitchen) or 'store' (flagged-location goods). */
  pay_after_variant?: 'cooked' | 'store';
}

const OrderConfirmationPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const colon = i18n.language?.toLowerCase().startsWith('fr') ? ' :' : ':';
  const navigate = useNavigate();
  const location = useLocation();
  const { profile, refetch: refetchProfile } = useUserProfileContext();
  const [missingEmailOpen, setMissingEmailOpen] = useState(false);

  const handleSkipMissingEmail = useCallback(() => {
    setMissingEmailOpen(false);
  }, []);

  const handleSavedMissingEmail = useCallback(async () => {
    setMissingEmailOpen(false);
    await refetchProfile();
  }, [refetchProfile]);

  // Get order data from navigation state
  const orderData = location.state as OrderConfirmationData;

  if (!orderData?.order && !orderData?.orders) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Box sx={{ textAlign: 'center', py: 4 }}>
          <Typography variant="h5" gutterBottom>
            {t('orders.orderNotFound', 'Order not found')}
          </Typography>
          <Button
            variant="contained"
            onClick={() => navigate('/dashboard')}
            startIcon={<Home />}
          >
            {t('common.goToDashboard', 'Go to Dashboard')}
          </Button>
        </Box>
      </Container>
    );
  }

  // Determine if we have single or multiple orders
  const isMultipleOrders =
    orderData.multipleOrders ||
    (orderData.orders && orderData.orders.length > 1);
  const orders = orderData.orders || (orderData.order ? [orderData.order] : []);
  // What the client pays, tax included when the order carries its tax (net pricing).
  const paidTotal = (order: OrderConfirmationOrder) =>
    orderTotalPaid(order, Number(order.total_amount) || 0);
  const totalAmount = orders.reduce((sum, order) => sum + paidTotal(order), 0);
  const taxTotal = orders.reduce((sum, order) => sum + orderTaxTotal(order), 0);
  const currency = orders[0]?.currency || 'USD';
  const serviceFeeTotal = orders.reduce(
    (sum, order) => sum + (Number(order.service_fee) || 0),
    0
  );

  // Wallet = paid from balance (no phone step). API uses mobile_money for MM; DB enum may use mobile_payment.
  const isWalletPayment = (src?: PaymentSource) => src === 'wallet';
  const hasPayAfterMerchantConfirm =
    orderData.pay_after_merchant_confirm === true ||
    orders.some((o) => o.pay_after_merchant_confirm === true);
  const payAfterStore = orderData.pay_after_variant === 'store';
  const isCookedFoodPickup =
    hasPayAfterMerchantConfirm &&
    orders.some(
      (o) =>
        o.fulfillment_method === 'pickup' || o.payment_timing === 'pay_at_pickup'
    );
  const hasPayAtDelivery =
    !hasPayAfterMerchantConfirm &&
    orders.some((o) => o.payment_timing === 'pay_at_delivery');
  const hasPayAtPickup =
    !hasPayAfterMerchantConfirm &&
    orders.some((o) => o.payment_timing === 'pay_at_pickup');
  // Diaspora orders name the person receiving them, not the person who paid.
  const recipientOrder = orders.find(
    (o) => o.is_third_party_recipient && o.recipient_name?.trim()
  );
  const recipientName = recipientOrder?.recipient_name?.trim() ?? null;
  const recipientPickup = recipientOrder?.fulfillment_method === 'pickup';
  const showMobilePaymentConfirmation =
    !hasPayAfterMerchantConfirm &&
    (isMultipleOrders
      ? orders.some(
          (o) =>
            o.payment_timing !== 'pay_at_delivery' &&
            o.payment_timing !== 'pay_at_pickup' &&
            !isWalletPayment(o.payment_source)
        )
      : orders[0]?.payment_timing !== 'pay_at_delivery' &&
        orders[0]?.payment_timing !== 'pay_at_pickup' &&
        !isWalletPayment(orders[0]?.payment_source));

  const handleGoToDashboard = () => {
    navigate('/dashboard');
  };

  const handleViewOrders = () => {
    navigate('/orders');
  };

  const handleViewOrder = (orderId: string) => {
    navigate(`/orders/${orderId}`);
  };

  const showMissingEmailBanner =
    Boolean(profile) && !profile?.email?.trim();

  return (
    <Container maxWidth="md" sx={{ py: { xs: 2, sm: 4 } }}>
      {showMissingEmailBanner && (
        <Box sx={{ mb: 2 }}>
          <MissingEmailBanner
            onAddEmail={() => setMissingEmailOpen(true)}
            severity="info"
          />
        </Box>
      )}
      <MissingEmailDialog
        open={missingEmailOpen}
        onSkip={handleSkipMissingEmail}
        onSaved={() => void handleSavedMissingEmail()}
      />
      {/* Success Header */}
      <Box sx={{ textAlign: 'center', mb: { xs: 3, sm: 4 } }}>
        <CheckCircle
          sx={{
            fontSize: { xs: 60, sm: 80 },
            color: 'success.main',
            mb: 2,
          }}
        />
        <Typography
          variant="h4"
          gutterBottom
          color="success.main"
          sx={{
            fontSize: { xs: '1.75rem', sm: '2.125rem' },
            lineHeight: 1.2,
          }}
        >
          {isMultipleOrders
            ? t(
                'orders.ordersPlacedSuccessfully',
                'Orders Placed Successfully!'
              )
            : t('orders.orderPlacedSuccessfully', 'Order Placed Successfully!')}
        </Typography>
        <Typography
          variant="h6"
          color="text.secondary"
          sx={{ fontSize: { xs: '1rem', sm: '1.25rem' } }}
        >
          {isMultipleOrders ? (
            <>
              {t('orders.orderCount', '{{count}} Orders Placed', {
                count: orders.length,
              })}
              <br />
              {t('orders.totalAmount', 'Total Amount')}:{' '}
              {formatMoney(totalAmount, currency)}
              {taxTotal > 0.005 ? (
                <>
                  <br />
                  <Typography variant="caption" color="text.secondary" component="span">
                    {t('orders.taxesLabel', 'Taxes')}{colon}{' '}
                    {formatMoney(taxTotal, currency)}
                  </Typography>
                </>
              ) : null}
              {serviceFeeTotal > 0 ? (
                <>
                  <br />
                  <Typography variant="caption" color="text.secondary" component="span">
                    {t('checkout.serviceFee', 'Service fee')}:{' '}
                    {formatMoney(serviceFeeTotal, currency)}
                    {' · '}
                    {t('checkout.serviceFeeHint', 'Helps us run secure checkout')}
                  </Typography>
                </>
              ) : null}
            </>
          ) : (
            <>
              {t('orders.orderNumber', 'Order Number')}:{' '}
              {orders[0].order_number}
            </>
          )}
        </Typography>

        <Stack
          direction="row"
          spacing={1}
          justifyContent="center"
          flexWrap="wrap"
          useFlexGap
          sx={{ mt: 2, my: 2, rowGap: 1, columnGap: 1 }}
        >
          {hasPayAfterMerchantConfirm ? (
            <Chip
              icon={<Schedule />}
              label={
                payAfterStore
                  ? t(
                      'orders.payAfterConfirm.chip',
                      'Pay after the store confirms'
                    )
                  : t(
                      'orders.cookedFood.payAfterConfirm.chip',
                      'Pay after kitchen confirms'
                    )
              }
              color="info"
              variant="outlined"
            />
          ) : hasPayAtDelivery ? (
            <Chip
              icon={<Schedule />}
              label={t('orders.payAtDelivery.confirmationTitle', 'Payment at delivery')}
              color="info"
              variant="outlined"
            />
          ) : hasPayAtPickup ? (
            <Chip
              icon={<StorefrontOutlined />}
              label={t('orders.pickup.payAtPickupShort', 'Pay at pickup')}
              color="info"
              variant="outlined"
            />
          ) : showMobilePaymentConfirmation ? (
            <Chip
              icon={<Phone />}
              label={t(
                'orders.paymentConfirmationRequired',
                'Payment Confirmation Required'
              )}
              color="primary"
              variant="outlined"
            />
          ) : (
            <Chip
              icon={<CheckCircle />}
              label={t('orders.paymentReceived', 'Payment received')}
              color="success"
              variant="outlined"
            />
          )}
          {recipientName && (
            <Chip
              icon={<CardGiftcard />}
              label={
                recipientPickup
                  ? t('orders.pickupForRecipient', 'Pickup for {{name}}', {
                      name: recipientName,
                    })
                  : t('orders.outForRecipient', 'Out for {{name}}', {
                      name: recipientName,
                    })
              }
              color="primary"
              variant="outlined"
            />
          )}
        </Stack>

        {recipientName && (
          <Typography variant="body2" color="text.secondary">
            {t(
              'orders.recipientNotifiedNotice',
              '{{name}} gets order updates on WhatsApp, or by text if WhatsApp is not available. They do not need your login.',
              { name: recipientName }
            )}
          </Typography>
        )}
      </Box>

      {/* Payment confirmation: pay-after kitchen / pay-now / PAD / pickup */}
      {hasPayAfterMerchantConfirm ? (
        <Card
          sx={{
            mb: { xs: 3, sm: 4 },
            bgcolor: 'info.50',
            border: '1px solid',
            borderColor: 'info.main',
            boxShadow: '0 4px 20px rgba(2, 136, 209, 0.12)',
          }}
        >
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                mb: 2,
                flexDirection: { xs: 'column', sm: 'row' },
                textAlign: { xs: 'center', sm: 'left' },
              }}
            >
              <Schedule
                sx={{
                  mr: { xs: 0, sm: 1 },
                  mb: { xs: 1, sm: 0 },
                  color: 'info.main',
                }}
              />
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 'bold',
                  color: 'info.dark',
                  fontSize: { xs: '1.1rem', sm: '1.25rem' },
                }}
              >
                {payAfterStore
                  ? t(
                      'orders.payAfterConfirm.title',
                      'Pay after the store confirms'
                    )
                  : t(
                      'orders.cookedFood.payAfterConfirm.title',
                      'Pay after the kitchen confirms'
                    )}
              </Typography>
            </Box>
            <Typography variant="body1" sx={{ color: 'info.dark', lineHeight: 1.6 }}>
              {payAfterStore
                ? t(
                    isCookedFoodPickup
                      ? 'orders.payAfterConfirm.bodyPickup'
                      : 'orders.payAfterConfirm.bodyDelivery',
                    isCookedFoodPickup
                      ? 'After the store confirms, we’ll send a Mobile Money payment request to your phone. Approve it within 45 minutes, then collect your order when it is ready.'
                      : 'After the store confirms, we’ll send a Mobile Money payment request to your phone. Approve it within 45 minutes and the store will prepare your order for delivery.'
                  )
                : isCookedFoodPickup
                ? t(
                    'orders.cookedFood.payAfterConfirm.bodyPickup',
                    'After the kitchen confirms, we’ll send a Mobile Money payment request to your phone. Once you approve it, they start preparing your order. Tap Complete order when you collect it.'
                  )
                : t(
                    'orders.cookedFood.payAfterConfirm.bodyDelivery',
                    'After the kitchen confirms, we’ll send a Mobile Money payment request to your phone. Once you approve it, they start preparing your order for delivery.'
                  )}
            </Typography>
            {payAfterStore ? (
              <Typography
                variant="body2"
                sx={{ color: 'info.dark', lineHeight: 1.6, mt: 1 }}
              >
                {t(
                  'orders.payAfterConfirm.storeNoConfirm',
                  'If the store doesn’t confirm within 60 minutes, your order is cancelled automatically and you are not charged.'
                )}
              </Typography>
            ) : null}
          </CardContent>
        </Card>
      ) : showMobilePaymentConfirmation ? (
        <Card
          sx={{
            mb: { xs: 3, sm: 4 },
            background: (theme) =>
              `linear-gradient(135deg, ${theme.palette.primary.light} 0%, ${theme.palette.primary.main} 100%)`,
            color: 'primary.contrastText',
            boxShadow: (theme) =>
              `0 4px 20px ${alpha(theme.palette.primary.main, 0.3)}`,
            border: '1px solid',
            borderColor: 'primary.dark',
          }}
        >
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                mb: 2,
                flexDirection: { xs: 'column', sm: 'row' },
                textAlign: { xs: 'center', sm: 'left' },
              }}
            >
              <Phone
                sx={{
                  mr: { xs: 0, sm: 1 },
                  mb: { xs: 1, sm: 0 },
                  color: 'white',
                }}
              />
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 'bold',
                  color: 'white',
                  fontSize: { xs: '1.1rem', sm: '1.25rem' },
                }}
              >
                {t(
                  'orders.paymentConfirmationRequired',
                  'Payment Confirmation Required'
                )}
              </Typography>
            </Box>
            <Typography
              variant="body1"
              sx={{ mb: 2, color: 'white', lineHeight: 1.6 }}
            >
              {t(
                'orders.paymentConfirmationMessage',
                'A payment request has been sent to your mobile phone. Please confirm the payment to complete your order.'
              )}
            </Typography>
            <Typography
              variant="body2"
              sx={{
                fontWeight: 'medium',
                color: 'rgba(255, 255, 255, 0.9)',
                backgroundColor: 'rgba(255, 255, 255, 0.1)',
                padding: '8px 12px',
                borderRadius: '6px',
                border: '1px solid rgba(255, 255, 255, 0.2)',
              }}
            >
              {t(
                'orders.paymentConfirmationDeadline',
                'Your order will be transmitted to the merchant within 24 hours once payment is confirmed.'
              )}
            </Typography>
          </CardContent>
        </Card>
      ) : hasPayAtDelivery ? (
        <Card
          sx={{
            mb: { xs: 3, sm: 4 },
            bgcolor: 'info.50',
            border: '1px solid',
            borderColor: 'info.main',
            boxShadow: '0 4px 20px rgba(2, 136, 209, 0.12)',
          }}
        >
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                mb: 2,
                flexDirection: { xs: 'column', sm: 'row' },
                textAlign: { xs: 'center', sm: 'left' },
              }}
            >
              <Schedule
                sx={{
                  mr: { xs: 0, sm: 1 },
                  mb: { xs: 1, sm: 0 },
                  color: 'info.main',
                }}
              />
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 'bold',
                  color: 'info.dark',
                  fontSize: { xs: '1.1rem', sm: '1.25rem' },
                }}
              >
                {t(
                  'orders.payAtDelivery.confirmationTitle',
                  'Payment at delivery'
                )}
              </Typography>
            </Box>
            <Typography variant="body1" sx={{ color: 'info.dark', lineHeight: 1.6 }}>
              {t(
                'orders.payAtDelivery.confirmationMessage',
                'You chose pay at delivery. When the agent arrives, they will send a mobile payment request. Approve it on your phone.'
              )}
            </Typography>
          </CardContent>
        </Card>
      ) : hasPayAtPickup ? (
        <Card
          sx={{
            mb: { xs: 3, sm: 4 },
            bgcolor: 'info.50',
            border: '1px solid',
            borderColor: 'info.main',
            boxShadow: '0 4px 20px rgba(2, 136, 209, 0.12)',
          }}
        >
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                mb: 2,
                flexDirection: { xs: 'column', sm: 'row' },
                textAlign: { xs: 'center', sm: 'left' },
              }}
            >
              <StorefrontOutlined
                sx={{
                  mr: { xs: 0, sm: 1 },
                  mb: { xs: 1, sm: 0 },
                  color: 'info.main',
                }}
              />
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 'bold',
                  color: 'info.dark',
                  fontSize: { xs: '1.1rem', sm: '1.25rem' },
                }}
              >
                {t(
                  'orders.pickup.confirmationCardTitle',
                  'Pay when you pick up'
                )}
              </Typography>
            </Box>
            <Typography variant="body1" sx={{ color: 'info.dark', lineHeight: 1.6 }}>
              {t(
                'orders.pickup.clientPaymentHint',
                'Pay at the store when you pick up. When your order is ready, tap Pay in the app and approve the request on your phone. The store will see the payment, then you can collect your order.'
              )}
            </Typography>
          </CardContent>
        </Card>
      ) : (
        <Card
          sx={{
            mb: { xs: 3, sm: 4 },
            bgcolor: 'success.50',
            border: '1px solid',
            borderColor: 'success.main',
            boxShadow: (theme) =>
              `0 4px 20px ${alpha(theme.palette.success.main, 0.15)}`,
          }}
        >
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Typography
              variant="h6"
              sx={{
                fontWeight: 'bold',
                color: 'success.dark',
                fontSize: { xs: '1.1rem', sm: '1.25rem' },
                textAlign: 'center',
              }}
            >
              {t(
                'orders.paidFromWalletTitle',
                'Order confirmed and paid'
              )}
            </Typography>
            <Typography
              variant="body1"
              sx={{
                mt: 1,
                color: 'text.secondary',
                lineHeight: 1.6,
                textAlign: 'center',
              }}
            >
              {t(
                'orders.paidFromWalletMessage',
                'Your order was paid from your Rendasua account. No further action is required.'
              )}
            </Typography>
          </CardContent>
        </Card>
      )}

      {/* Order Details */}
      <Card sx={{ mb: { xs: 3, sm: 4 } }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              mb: 3,
              flexDirection: { xs: 'column', sm: 'row' },
              textAlign: { xs: 'center', sm: 'left' },
            }}
          >
            <Receipt
              sx={{
                mr: { xs: 0, sm: 1 },
                mb: { xs: 1, sm: 0 },
                color: 'primary.main',
              }}
            />
            <Typography
              variant="h6"
              sx={{
                fontWeight: 'bold',
                fontSize: { xs: '1.1rem', sm: '1.25rem' },
              }}
            >
              {isMultipleOrders
                ? t('orders.ordersDetails', 'Orders Details')
                : t('orders.orderDetails', 'Order Details')}
            </Typography>
          </Box>

          {isMultipleOrders ? (
            // Multiple Orders Display
            <Box>
              {orders.map((order, index) => (
                <Card key={order.id} variant="outlined" sx={{ mb: 2 }}>
                  <CardContent sx={{ p: 2 }}>
                    <Typography
                      variant="subtitle1"
                      sx={{ mb: 2, fontWeight: 'bold' }}
                    >
                      {t('orders.orderNumber', 'Order')} #{index + 1}:{' '}
                      {order.order_number}
                    </Typography>

                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Box sx={{ mb: 1 }}>
                          <Typography
                            variant="subtitle2"
                            color="text.secondary"
                          >
                            {t('orders.orderStatus', 'Status')}
                          </Typography>
                          <Chip
                            label={t(
                              `orders.status.${order.current_status}`,
                              order.current_status
                            )}
                            color="warning"
                            size="small"
                          />
                        </Box>

                        <Box sx={{ mb: 1 }}>
                          <Typography
                            variant="subtitle2"
                            color="text.secondary"
                          >
                            {t('orders.orderAmount', 'Amount')}
                          </Typography>
                          <Typography
                            variant="body1"
                            sx={{ fontWeight: 'medium' }}
                          >
                            {formatMoney(paidTotal(order), order.currency)}
                          </Typography>
                        </Box>
                      </Grid>

                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Box sx={{ mb: 1 }}>
                          <Typography
                            variant="subtitle2"
                            color="text.secondary"
                          >
                            {t('orders.orderDate', 'Date')}
                          </Typography>
                          <Typography variant="body1">
                            {new Date(order.created_at).toLocaleDateString()}
                          </Typography>
                        </Box>

                        <Box sx={{ mb: 1 }}>
                          <Typography
                            variant="subtitle2"
                            color="text.secondary"
                          >
                            {t('orders.orderTime', 'Time')}
                          </Typography>
                          <Typography variant="body1">
                            {new Date(order.created_at).toLocaleTimeString()}
                          </Typography>
                        </Box>
                      </Grid>
                    </Grid>
                  </CardContent>
                </Card>
              ))}

              {/* Total Summary */}
              <Card
                variant="outlined"
                sx={{ bgcolor: 'primary.50', borderColor: 'primary.200' }}
              >
                <CardContent sx={{ p: 2 }}>
                  <Box
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                      {t('orders.totalAmount', 'Total Amount')}
                    </Typography>
                    <Typography
                      variant="h6"
                      color="primary.main"
                      sx={{ fontWeight: 'bold' }}
                    >
                      {formatMoney(totalAmount, currency)}
                    </Typography>
                  </Box>
                </CardContent>
              </Card>
            </Box>
          ) : (
            // Single Order Display
            <Grid container spacing={{ xs: 2, sm: 3 }}>
              <Grid size={{ xs: 12, md: 6 }}>
                <Box sx={{ mb: 2 }}>
                  <Typography variant="subtitle2" color="text.secondary">
                    {t('orders.orderNumber', 'Order Number')}
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 'medium' }}>
                    {orders[0].order_number}
                  </Typography>
                </Box>

                <Box sx={{ mb: 2 }}>
                  <Typography variant="subtitle2" color="text.secondary">
                    {t('orders.orderStatus', 'Order Status')}
                  </Typography>
                  <Chip
                    label={t(
                      `orders.status.${orders[0].current_status}`,
                      orders[0].current_status
                    )}
                    color="warning"
                    size="small"
                  />
                </Box>

                <Box sx={{ mb: 2 }}>
                  <Typography variant="subtitle2" color="text.secondary">
                    {t('orders.totalAmount', 'Total Amount')}
                  </Typography>
                  <Typography
                    variant="h6"
                    color="primary.main"
                    sx={{ fontWeight: 'bold' }}
                  >
                    {formatMoney(paidTotal(orders[0]), orders[0].currency)}
                  </Typography>
                  {orderTaxTotal(orders[0]) > 0.005 ? (
                    <Typography variant="caption" color="text.secondary" display="block">
                      {t('orders.taxesLabel', 'Taxes')}{colon}{' '}
                      {formatMoney(orderTaxTotal(orders[0]), orders[0].currency)}
                    </Typography>
                  ) : null}
                  {(Number(orders[0].service_fee) || 0) > 0 ? (
                    <Typography variant="caption" color="text.secondary">
                      {t('checkout.serviceFee', 'Service fee')}:{' '}
                      {formatMoney(Number(orders[0].service_fee), orders[0].currency)}
                      {' · '}
                      {t('checkout.serviceFeeHint', 'Helps us run secure checkout')}
                    </Typography>
                  ) : null}
                </Box>
              </Grid>

              <Grid size={{ xs: 12, md: 6 }}>
                <Box sx={{ mb: 2 }}>
                  <Typography variant="subtitle2" color="text.secondary">
                    {t('orders.orderDate', 'Order Date')}
                  </Typography>
                  <Typography variant="body1">
                    {new Date(orders[0].created_at).toLocaleDateString()}
                  </Typography>
                </Box>

                <Box sx={{ mb: 2 }}>
                  <Typography variant="subtitle2" color="text.secondary">
                    {t('orders.orderTime', 'Order Time')}
                  </Typography>
                  <Typography variant="body1">
                    {new Date(orders[0].created_at).toLocaleTimeString()}
                  </Typography>
                </Box>
              </Grid>
            </Grid>
          )}
        </CardContent>
      </Card>

      {/* Next Steps: different copy for wallet vs mobile payment */}
      <Card sx={{ mb: 4 }}>
        <CardContent>
          <Box sx={{ display: 'flex', alignItems: 'center', mb: 3 }}>
            <Schedule sx={{ mr: 1, color: 'primary.main' }} />
            <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
              {t('orders.nextSteps', 'Next Steps')}
            </Typography>
          </Box>

          {hasPayAfterMerchantConfirm ? (
            <Box component="ol" sx={{ pl: 2 }}>
              <Box component="li" sx={{ mb: 2 }}>
                <Typography variant="body1">
                  {payAfterStore
                    ? t(
                        'orders.payAfterConfirm.step1',
                        'Your order has been sent to the store.'
                      )
                    : t(
                        'orders.cookedFood.payAfterConfirm.step1',
                        'Your order has been sent to the kitchen.'
                      )}
                </Typography>
              </Box>
              <Box component="li" sx={{ mb: 2 }}>
                <Typography variant="body1">
                  {payAfterStore
                    ? t(
                        'orders.payAfterConfirm.step2',
                        'When the store confirms, we’ll send a Mobile Money payment request to your phone. Approve it within 45 minutes so the store can prepare your order.'
                      )
                    : t(
                        'orders.cookedFood.payAfterConfirm.step2',
                        'When the kitchen confirms, we’ll send a Mobile Money payment request to your phone. Approve it so they can start preparing.'
                      )}
                </Typography>
              </Box>
              <Box component="li">
                <Typography variant="body1">
                  {isCookedFoodPickup
                    ? t(
                        'orders.cookedFood.payAfterConfirm.step3Pickup',
                        'When your order is ready, pick it up and tap Complete order in the app. Track progress in My Orders.'
                      )
                    : t(
                        'orders.cookedFood.payAfterConfirm.step3Delivery',
                        'We’ll notify you as your order is prepared and delivered. Track progress in My Orders.'
                      )}
                </Typography>
              </Box>
            </Box>
          ) : showMobilePaymentConfirmation ? (
            <Box component="ol" sx={{ pl: 2 }}>
              <Box component="li" sx={{ mb: 2 }}>
                <Typography variant="body1">
                  {t(
                    'orders.step1',
                    'Check your mobile phone for a payment request notification'
                  )}
                </Typography>
              </Box>
              <Box component="li" sx={{ mb: 2 }}>
                <Typography variant="body1">
                  {t(
                    'orders.step2',
                    'Confirm the payment request to authorize the transaction'
                  )}
                </Typography>
              </Box>
              <Box component="li" sx={{ mb: 2 }}>
                <Typography variant="body1">
                  {t(
                    'orders.step3',
                    'Your order will be transmitted to the merchant within 24 hours'
                  )}
                </Typography>
              </Box>
              <Box component="li">
                <Typography variant="body1">
                  {t(
                    'orders.step4',
                    'You will receive updates on your order status via email and in-app notifications'
                  )}
                </Typography>
              </Box>
            </Box>
          ) : hasPayAtDelivery ? (
            <Box component="ol" sx={{ pl: 2 }}>
              <Box component="li" sx={{ mb: 2 }}>
                <Typography variant="body1">
                  {t(
                    'orders.payAtDelivery.step1',
                    'Your order has been sent to the merchant.'
                  )}
                </Typography>
              </Box>
              <Box component="li" sx={{ mb: 2 }}>
                <Typography variant="body1">
                  {t(
                    'orders.payAtDelivery.step2',
                    'When the agent arrives, they will send a mobile payment request. Approve it on your phone.'
                  )}
                </Typography>
              </Box>
              <Box component="li">
                <Typography variant="body1">
                  {t(
                    'orders.payAtDelivery.step3',
                    'You will receive updates on your order status via email and in-app notifications. Track progress in My Orders.'
                  )}
                </Typography>
              </Box>
            </Box>
          ) : hasPayAtPickup ? (
            <Box component="ol" sx={{ pl: 2 }}>
              <Box component="li" sx={{ mb: 2 }}>
                <Typography variant="body1">
                  {t(
                    'orders.payAtDelivery.step1',
                    'Your order has been sent to the merchant.'
                  )}
                </Typography>
              </Box>
              <Box component="li" sx={{ mb: 2 }}>
                <Typography variant="body1">
                  {t(
                    'orders.pickup.clientPaymentHint',
                    'Pay at the store when you pick up. When your order is ready, tap Pay in the app and approve the request on your phone. The store will see the payment, then you can collect your order.'
                  )}
                </Typography>
              </Box>
              <Box component="li">
                <Typography variant="body1">
                  {t(
                    'orders.payAtDelivery.step3',
                    'You will receive updates on your order status via email and in-app notifications. Track progress in My Orders.'
                  )}
                </Typography>
              </Box>
            </Box>
          ) : (
            <Box component="ol" sx={{ pl: 2 }}>
              <Box component="li" sx={{ mb: 2 }}>
                <Typography variant="body1">
                  {t(
                    'orders.walletStep1',
                    'Your order has been sent to the merchant'
                  )}
                </Typography>
              </Box>
              <Box component="li">
                <Typography variant="body1">
                  {t(
                    'orders.walletStep2',
                    'You will receive updates on your order status via email and in-app notifications. Track progress in My Orders.'
                  )}
                </Typography>
              </Box>
            </Box>
          )}
        </CardContent>
      </Card>

      {isMultipleOrders ? (
        <Card sx={{ mb: { xs: 3, sm: 4 } }}>
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>
              {t('orders.yourOrders', 'Your orders')}
            </Typography>
            <Stack divider={<Divider flexItem />} spacing={1}>
              {orders.map((order) => (
                <Box
                  key={order.id}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 2,
                    pt: 1,
                  }}
                >
                  <Typography variant="body1">
                    {t('orders.orderNumber', 'Order Number')}:{' '}
                    {order.order_number}
                  </Typography>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => handleViewOrder(order.id)}
                  >
                    {t('orders.viewOrder', 'View order')}
                  </Button>
                </Box>
              ))}
            </Stack>
          </CardContent>
        </Card>
      ) : null}

      {/* Action Buttons */}
      <Box
        sx={{
          display: 'flex',
          gap: 2,
          justifyContent: 'center',
          flexDirection: { xs: 'column', sm: 'row' },
          px: { xs: 1, sm: 0 },
        }}
      >
        {isMultipleOrders ? (
          <Button
            variant="contained"
            onClick={handleViewOrders}
            startIcon={<Receipt />}
            size="large"
            sx={{
              maxWidth: { xs: '100%', sm: '240px' },
              width: { xs: '100%', sm: 'auto' },
            }}
          >
            {t('orders.viewAllOrders', 'View All Orders')}
          </Button>
        ) : (
          <>
            <Button
              variant="contained"
              onClick={() => handleViewOrder(orders[0].id)}
              startIcon={<Receipt />}
              size="large"
              sx={{
                maxWidth: { xs: '100%', sm: '240px' },
                width: { xs: '100%', sm: 'auto' },
              }}
            >
              {t('orders.viewOrder', 'View order')}
            </Button>
            <Button
              variant="outlined"
              onClick={handleViewOrders}
              size="large"
              sx={{
                maxWidth: { xs: '100%', sm: '240px' },
                width: { xs: '100%', sm: 'auto' },
              }}
            >
              {t('orders.viewAllOrders', 'View All Orders')}
            </Button>
          </>
        )}
        <Button
          variant="text"
          onClick={handleGoToDashboard}
          startIcon={<Home />}
          size="large"
          sx={{
            maxWidth: { xs: '100%', sm: '200px' },
            width: { xs: '100%', sm: 'auto' },
          }}
        >
          {t('common.goToDashboard', 'Go to Dashboard')}
        </Button>
      </Box>
    </Container>
  );
};

export default OrderConfirmationPage;
