import { useCallback, useMemo, useState } from 'react';
import { paymentPillLabel, paymentPillTone } from '../../../utils/paymentStatusDisplay';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Divider, List, Text } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import { StatusPill } from '../../../components/common/StatusPill';
import type { Theme } from '../../../theme';
import type { Order } from '../../../types/agent';
import { agentApi } from '../../../services/agentApi';
import { useOrderStripePayment } from '../../../hooks/useOrderStripePayment';
import { formatCurrency } from '../../../utils/formatters';
import { resolveOrderPricing } from '../../../utils/orderAmounts';
import { OrderStatusHistoryTimeline } from './OrderStatusHistoryTimeline';
import {
  isDepositPending,
  hasLivePendingDepositTx,
  remainingAfterDeposit,
} from '../../../utils/depositResume';
import { formatMoney } from '../../../utils/money';
import {
  formatTaxRate,
  orderTaxLines,
  orderTaxTotal,
  orderTotalPaid,
} from '../../../utils/orderTaxLines';
import { openOrderReceipt } from '../../../services/orderDocumentsApi';
import { shouldShowDeliveryFeeRow } from '../../../utils/deliveryFeeRow';

function formatWhen(locale: string, iso: string): string {
  return new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

function SummaryRow({
  label,
  value,
  colors,
  bold,
}: {
  label: string;
  value: string;
  colors: Theme['colors'];
  bold?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6, gap: 12 }}>
      <Text variant="bodyMedium" style={{ color: colors.text.secondary, flex: 1 }}>
        {label}
      </Text>
      <Text
        variant={bold ? 'titleMedium' : 'bodyMedium'}
        style={{ fontWeight: bold ? '700' : '400', maxWidth: '52%', textAlign: 'right' }}
      >
        {value}
      </Text>
    </View>
  );
}

type Props = {
  order: Order;
  /** The primary Pay now card at the top of the order handles this payment. */
  hideRetryPayment?: boolean;
  locale: string;
  cardStyle?: object;
  onRefetch?: () => void | Promise<void>;
  onNotify?: (message: string) => void;
  onAwaitingPayment?: (params: {
    orderIds: string[];
    phoneE164: string;
    source: 'retry' | 'order-detail';
    orderNumbers?: string[];
    isDepositOrder?: boolean;
    depositAmount?: number;
    amountDue?: number;
    currency?: string;
  }) => void;
};

function paymentChipColors(
  status: string | undefined,
  c: Theme['colors']
): { backgroundColor: string; textColor: string } {
  switch (paymentPillTone(status)) {
    case 'success':
      return { backgroundColor: `${c.success.light}55`, textColor: c.success.dark };
    case 'info':
      return { backgroundColor: `${c.info.light}55`, textColor: c.info.dark };
    case 'error':
      return { backgroundColor: `${c.error.light}55`, textColor: c.error.dark };
    case 'warning':
      return { backgroundColor: `${c.warning.light}90`, textColor: c.warning.dark };
    default:
      return { backgroundColor: c.divider, textColor: c.text.secondary };
  }
}

function isStripeCardOrder(order: Order): boolean {
  return order.payment_source === 'credit_card';
}

function showRetryPayNow(order: Order): boolean {
  if (
    order.pay_after_merchant_confirm === true &&
    order.current_status === 'confirmed' &&
    order.payment_status !== 'paid' &&
    order.payment_status !== 'authorized'
  ) {
    return true;
  }
  if (
    order.pay_after_agent_assigned === true &&
    order.current_status === 'assigned_to_agent' &&
    order.payment_status !== 'paid' &&
    order.payment_status !== 'authorized'
  ) {
    return true;
  }
  return (
    order.current_status === 'pending_payment' &&
    order.payment_timing === 'pay_now' &&
    order.payment_status !== 'paid' &&
    !isDepositPending(order)  // Don't show retry pay-now when deposit is pending
  );
}

export function OrderClientSummaryCard({
  order,
  hideRetryPayment = false,
  locale,
  cardStyle,
  onRefetch,
  onNotify,
  onAwaitingPayment,
}: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const { pay: payWithStripeSheet } = useOrderStripePayment();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [payingDeposit, setPayingDeposit] = useState(false);
  const [openingReceipt, setOpeningReceipt] = useState(false);

  const pricing = useMemo(() => resolveOrderPricing(order), [order]);
  const taxTotal = useMemo(() => orderTaxTotal(order), [order]);
  const taxLines = useMemo(() => orderTaxLines(order), [order]);
  const totalShown = orderTotalPaid(order, pricing.total);
  const isPaid = order.payment_status === 'paid';
  // Stripe hosts a receipt for card payments only; Mobile Money has none.
  const stripeReceiptUrl =
    order.payment_source === 'credit_card' && order.stripe_receipt_url ? order.stripe_receipt_url : null;

  const handleOpenReceipt = useCallback(async () => {
    setOpeningReceipt(true);
    try {
      const ok = await openOrderReceipt(order.id);
      if (!ok) onNotify?.(t('orders.receipt.error', 'Could not open the receipt. Please try again.'));
    } catch {
      onNotify?.(t('orders.receipt.error', 'Could not open the receipt. Please try again.'));
    } finally {
      setOpeningReceipt(false);
    }
  }, [onNotify, order.id, t]);
  const cur = order.currency || 'XAF';
  const history = order.order_status_history ?? [];
  const payLabel = paymentPillLabel(order.payment_status, t);

  const paymentChipStyle = useMemo(
    () => paymentChipColors(order.payment_status, colors),
    [order.payment_status, colors]
  );

  const depositIsPending = isDepositPending(order);
  const canRetry =
    !hideRetryPayment && showRetryPayNow(order) && !!onRefetch && !!onNotify;
  const canPayDeposit =
    depositIsPending && !!onRefetch && !!onNotify && !!onAwaitingPayment;

  const handleRetryPayment = useCallback(async () => {
    if (!onRefetch || !onNotify) return;
    setRetrying(true);
    try {
      const stripeOrder = isStripeCardOrder(order);
      const response = await agentApi.orders.retryPayment(
        order.id,
        stripeOrder ? { stripe_payment_method: 'payment_sheet' } : undefined
      );
      if (stripeOrder) {
        if (response.payment_intent_client_secret) {
          const payResult = await payWithStripeSheet({
            clientSecret: response.payment_intent_client_secret,
            transactionId: response.payment_transaction?.transaction_id,
          });
          if (payResult.status === 'cancelled') {
            onNotify(t('orders.retryPayment.cancelled', 'Payment cancelled.'));
            return;
          }
          if (payResult.status === 'failed') {
            onNotify(
              payResult.message ||
                t('orders.retryPayment.error', 'Failed to retry payment')
            );
            return;
          }
          onNotify(
            payResult.status === 'authorized'
              ? order.fulfillment_method === 'pickup' ||
                order.payment_timing === 'pay_at_pickup'
                ? t(
                    'orders.retryPayment.authorizedPickup',
                    'Card authorized. You will be charged when you collect your order at the store.'
                  )
                : t(
                    'orders.retryPayment.authorized',
                    'Card authorized. You will be charged when the delivery agent picks up your order.'
                  )
              : t('orders.retryPayment.success', 'Payment completed successfully.')
          );
        } else if (response.checkout_url) {
          await Linking.openURL(response.checkout_url);
          onNotify(
            t(
              'orders.retryPayment.successStripe',
              'Opening secure card payment in your browser.'
            )
          );
        } else {
          onNotify(t('orders.retryPayment.error', 'Failed to retry payment'));
          return;
        }
      } else {
        const phoneE164 = order.client?.user?.phone_number?.trim() || '';
        if (onAwaitingPayment) {
          onAwaitingPayment({
            orderIds: [order.id],
            phoneE164,
            source: 'retry',
            orderNumbers: order.order_number ? [order.order_number] : undefined,
          });
        } else {
          onNotify(
            t(
              'orders.retryPayment.success',
              'Payment retry started. Please check your phone to approve.'
            )
          );
          await onRefetch();
        }
        return;
      }
      await onRefetch();
    } catch (e: unknown) {
      const msg =
        e instanceof Error
          ? e.message
          : t('orders.retryPayment.error', 'Failed to retry payment');
      onNotify(msg);
    } finally {
      setRetrying(false);
    }
  }, [onAwaitingPayment, onNotify, onRefetch, order, payWithStripeSheet, t]);

  const handlePayDeposit = useCallback(async () => {
    if (!onRefetch || !onNotify || !onAwaitingPayment) return;
    setPayingDeposit(true);
    
    const phoneE164 = order.client?.user?.phone_number?.trim() || '';
    const depositAmount = order.deposit_amount ?? 0;
    const amountDue = remainingAfterDeposit(order);
    
    // Poll-only path: if live pending deposit tx exists, navigate directly to await (no POST)
    // Per PE: prefer poll when deposit_mobile_payment_transaction_id is set AND deposit pending
    if (hasLivePendingDepositTx(order)) {
      onAwaitingPayment({
        orderIds: [order.id],
        phoneE164,
        source: 'order-detail',
        orderNumbers: order.order_number ? [order.order_number] : undefined,
        isDepositOrder: true,
        depositAmount,
        amountDue,
        currency: order.currency,
      });
      setPayingDeposit(false);
      return;
    }
    
    // Retry path: no live pending attempt → POST retry-deposit-payment
    try {
      const response = await agentApi.orders.retryDepositPayment(order.id, {});
      
      // Handle 200 with deposit_status "paid": already paid, refresh order
      if (response.deposit_status === 'paid') {
        onNotify(
          response.message ||
          t('deposit.alreadyPaid', 'Deposit is already paid')
        );
        await onRefetch();
        return;
      }
      
      // Handle 200 with new transaction: navigate to await screen
      if (!response.success) {
        throw new Error(response.message || 'Failed to initiate deposit payment');
      }
      
      onAwaitingPayment({
        orderIds: [order.id],
        phoneE164,
        source: 'order-detail',
        orderNumbers: order.order_number ? [order.order_number] : undefined,
        isDepositOrder: true,
        depositAmount: response.deposit_amount ?? depositAmount,
        amountDue: response.amount_due ?? amountDue,
        currency: order.currency,
      });
    } catch (e: unknown) {
      // Handle ALL 409 codes as soft poll/retry-once: open await/poll without hard error
      // Nest contract (PR #288 @ 1c260326):
      // - DEPOSIT_PAYMENT_PENDING → existing pending tx
      // - DEPOSIT_PAYMENT_PROCESSING → prior MoMo success/authorized, deposit unpaid
      // - CONCURRENT_RETRY_DETECTED → soft race, poll/retry-once
      const errorCode = (e as any)?.code;
      if (
        errorCode === 'DEPOSIT_PAYMENT_PENDING' ||
        errorCode === 'DEPOSIT_PAYMENT_PROCESSING' ||
        errorCode === 'CONCURRENT_RETRY_DETECTED'
      ) {
        onAwaitingPayment({
          orderIds: [order.id],
          phoneE164,
          source: 'order-detail',
          orderNumbers: order.order_number ? [order.order_number] : undefined,
          isDepositOrder: true,
          depositAmount,
          amountDue,
          currency: order.currency,
        });
        return;
      }
      
      // Hard error: show message
      const msg =
        e instanceof Error
          ? e.message
          : t('deposit.paymentError', 'Failed to start deposit payment');
      onNotify(msg);
    } finally {
      setPayingDeposit(false);
    }
  }, [onAwaitingPayment, onNotify, onRefetch, order, t]);

  return (
    <View style={cardStyle ?? undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginBottom: spacing.sm }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: borderRadius.sm,
            backgroundColor: colors.primaryTint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <MaterialCommunityIcons name="receipt-text-outline" size={22} color={colors.primary.main} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
            {t('orders.clientManage.summaryTitle', 'Payment & summary')}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
            {t('orders.clientManage.summarySubtitle', 'Amounts, payment, and status updates')}
          </Text>
        </View>
      </View>

      <Divider style={{ marginBottom: spacing.sm }} />

      <SummaryRow
        label={t('orders.clientManage.orderDate', 'Order date')}
        value={formatWhen(locale, order.created_at)}
        colors={colors}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 12 }}>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary, flex: 1 }}>
          {t('orders.clientManage.paymentLabel', 'Payment')}
        </Text>
        <StatusPill
          label={payLabel}
          backgroundColor={paymentChipStyle.backgroundColor}
          textColor={paymentChipStyle.textColor}
          style={{ maxWidth: '56%' }}
        />
      </View>

      {canRetry ? (
        <View style={{ marginTop: spacing.sm, marginBottom: spacing.xs }}>
          <Button
            mode="contained"
            buttonColor={colors.warning.main}
            textColor={colors.text.primary}
            onPress={() => void handleRetryPayment()}
            loading={retrying}
            disabled={retrying}
          >
            {t('orders.retryPayment.cta', 'Retry payment')}
          </Button>
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: spacing.xs }}>
            {t(
              isStripeCardOrder(order)
                ? 'orders.retryPayment.helperStripe'
                : 'orders.retryPayment.helper',
              isStripeCardOrder(order)
                ? 'Complete card payment in the payment sheet or browser.'
                : 'You can also cancel the order if you changed your mind.'
            )}
          </Text>
        </View>
      ) : null}

      {canPayDeposit ? (
        <View style={{ marginTop: spacing.sm, marginBottom: spacing.xs }}>
          <Button
            mode="contained"
            buttonColor={colors.primary.main}
            textColor={colors.background.paper}
            onPress={() => void handlePayDeposit()}
            loading={payingDeposit}
            disabled={payingDeposit}
          >
            {t('deposit.payDepositCta', 'Pay deposit · {{amount}}', {
              amount: formatMoney(order.deposit_amount ?? 0, cur),
            })}
          </Button>
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: spacing.xs }}>
            {t(
              'deposit.resumeHelper',
              'Pay the reservation deposit to confirm your order. You will pay the remaining amount when you receive your order.'
            )}
          </Text>
        </View>
      ) : null}

      <SummaryRow
        label={t('client.placeOrder.summary.subtotal', 'Subtotal')}
        value={formatCurrency(pricing.subtotal, cur, locale)}
        colors={colors}
      />
      {/* No delivery fee (pickup, eat-in, free delivery): leave the row out. */}
      {shouldShowDeliveryFeeRow(pricing.deliveryFee) ? (
        <SummaryRow
          label={t('client.placeOrder.summary.deliveryFee', 'Delivery fee')}
          value={formatCurrency(pricing.deliveryFee, cur, locale)}
          colors={colors}
        />
      ) : null}
      {pricing.serviceFee > 0.005 ? (
        <SummaryRow
          label={t('checkout.serviceFee', 'Service fee')}
          value={formatCurrency(pricing.serviceFee, cur, locale)}
          colors={colors}
        />
      ) : null}
      {taxTotal > 0.005 ? (
        <>
          <SummaryRow
            label={t('orders.clientManage.taxesLabel', 'Taxes')}
            value={formatCurrency(taxTotal, cur, locale)}
            colors={colors}
          />
          {taxLines.length > 1
            ? taxLines.map((line) => (
                <View
                  key={line.key}
                  style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4, paddingLeft: spacing.md }}
                >
                  <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                    {t(`orders.clientManage.taxLine.${line.key}`, line.key.toUpperCase())} ({formatTaxRate(line.rate, locale)})
                  </Text>
                  <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                    {formatCurrency(line.amount, cur, locale)}
                  </Text>
                </View>
              ))
            : null}
        </>
      ) : null}

      <Divider style={{ marginVertical: spacing.sm }} />

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm }}>
        <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {isPaid
            ? t('orders.clientManage.totalPaid', 'Total paid')
            : t('client.placeOrder.summary.total', 'Total')}
        </Text>
        <Text variant="headlineSmall" style={{ color: colors.primary.main, fontWeight: '800' }}>
          {formatCurrency(totalShown, cur, locale)}
        </Text>
      </View>

      {isPaid ? (
        <View style={{ marginBottom: spacing.sm, gap: spacing.xs }}>
          <Button
            mode="outlined"
            icon="file-download-outline"
            textColor={colors.primary.main}
            style={{ borderColor: colors.primary.main }}
            onPress={() => void handleOpenReceipt()}
            loading={openingReceipt}
            disabled={openingReceipt}
            testID="order-download-receipt"
          >
            {t('orders.receipt.download', 'Download receipt')}
          </Button>
          {stripeReceiptUrl ? (
            <Button
              mode="text"
              icon="open-in-new"
              textColor={colors.primary.main}
              onPress={() => void Linking.openURL(stripeReceiptUrl)}
              testID="order-stripe-receipt"
            >
              {t('orders.receipt.viewStripe', 'View Stripe receipt')}
            </Button>
          ) : null}
        </View>
      ) : null}

      {(order.deposit_amount ?? 0) > 0 &&
      (order.deposit_status === 'pending' || order.deposit_status === 'paid') ? (
        <View style={{ marginBottom: spacing.sm }}>
          <SummaryRow
            label={
              order.deposit_status === 'paid'
                ? t('deposit.summaryPaid', 'Deposit paid')
                : t('deposit.summaryDue', 'Deposit due')
            }
            value={formatCurrency(order.deposit_amount ?? 0, cur, locale)}
            colors={colors}
          />
          {order.payment_status !== 'paid' ? (
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: 4,
                gap: 12,
              }}
            >
              <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700', flex: 1 }}>
                {t('deposit.amountDue', 'Amount due')}
              </Text>
              <Text
                variant="titleMedium"
                style={{
                  color:
                    order.deposit_status === 'paid'
                      ? colors.primary.main
                      : colors.text.primary,
                  fontWeight: '800',
                  maxWidth: '52%',
                  textAlign: 'right',
                }}
              >
                {formatCurrency(remainingAfterDeposit(order), cur, locale)}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {history.length > 0 ? (
        <List.Accordion
          title={t('orders.clientManage.historyTitle', 'Status history')}
          description={t('orders.clientManage.historyCount', '{{count}} updates', { count: history.length })}
          expanded={historyOpen}
          onPress={() => setHistoryOpen((o) => !o)}
          titleStyle={{ fontWeight: '700', color: colors.text.primary, fontSize: 15 }}
          descriptionStyle={{ color: colors.text.secondary, fontSize: 12 }}
          style={{
            backgroundColor: colors.pageBackground,
            borderRadius: borderRadius.sm,
            marginHorizontal: -4,
            marginBottom: spacing.sm,
          }}
        >
          <OrderStatusHistoryTimeline entries={history} locale={locale} />
        </List.Accordion>
      ) : (
        <Text variant="bodySmall" style={{ color: colors.text.secondary, fontStyle: 'italic' }}>
          {t('orders.clientManage.historyEmpty', 'No status changes recorded yet.')}
        </Text>
      )}
    </View>
  );
}
