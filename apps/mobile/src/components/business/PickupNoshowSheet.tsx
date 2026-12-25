import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { useOrdersApi } from '../../contexts/OrdersApiContext';
import { businessApi } from '../../services/businessApi';
import type { BusinessOrder } from '../../types/business/orders';
import { formatMoney } from '../../utils/money';
import { formatNoshowCountdown, isCashAtPickupOrder } from '../../utils/cashAtPickup';
import type { BuyerReliabilitySummary } from '../../types/agent';
import { BuyerReliabilityBadge } from './BuyerReliabilityBadge';
import { ActionLoadingDialog } from '../feedback/ActionLoadingDialog';

/** iOS freezes if a second Modal presents while another is still dismissing. */
function waitForModalDismiss(ms = 350): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

type Reason = { id: string; reason: string };
type Preview = {
  canCancel: boolean;
  hours: number;
  cancellationFee: number;
  cancellationFeePercent: number;
  merchantShare: number;
  refundAmount: number;
  currency: string;
  /** > 0 for an unpaid pay-at-pickup order: the held deposit is the no-show penalty (no fee). */
  depositForfeitAmount?: number;
  graceMinutes?: number;
  opensAt?: string | null;
  noshowPenalty?: 'strike' | string;
  buyer_reliability?: BuyerReliabilitySummary | null;
};

type Props = {
  visible: boolean;
  order: BusinessOrder;
  onDismiss: () => void;
  /** May return the screen refresh promise; the blocking loader waits for it. */
  onSuccess: () => void | Promise<unknown>;
};

export function PickupNoshowSheet({ visible, order, onDismiss, onSuccess }: Props) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const ordersApi = useOrdersApi();
  const insets = useSafeAreaInsets();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reasons, setReasons] = useState<Reason[]>([]);
  const [reasonId, setReasonId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** No-show submission in flight: sheet hidden, full-screen blocker shown instead. */
  const [submittingNoShow, setSubmittingNoShow] = useState(false);
  /** Blocker appears only after the sheet finished dismissing (iOS modal sequencing). */
  const [noShowLoaderVisible, setNoShowLoaderVisible] = useState(false);
  const submitInFlightRef = useRef(false);

  useEffect(() => {
    if (!visible) return undefined;
    let cancelled = false;
    const lang = i18n.language?.startsWith('fr') ? 'fr' : 'en';
    Promise.all([
      ordersApi.pickupNoshowPreview(order.id) as Promise<Preview>,
      businessApi.failedPickups.reasons(lang),
    ])
      .then(([next, reasonRes]) => {
        if (cancelled) return;
        setPreview(next);
        setReasons(reasonRes.reasons ?? []);
      })
      .catch(() => {
        if (!cancelled) setError(t('orders.pickupNoshow.loadError', 'Could not load pickup options'));
      });
    return () => {
      cancelled = true;
    };
  }, [visible, order.id, i18n.language, t, ordersApi]);

  const remind = async () => {
    setBusy(true);
    setError(null);
    try {
      await ordersApi.pickupReminder(order.id);
      onSuccess();
    } catch (err: any) {
      setError(err?.message || t('orders.pickupNoshow.remindError', 'Could not send the reminder'));
    } finally {
      setBusy(false);
    }
  };

  const cancelPickup = async () => {
    if (submitInFlightRef.current) return;
    if (!reasonId) {
      setError(t('orders.failPickup.selectReasonRequired', 'Please select a failure reason'));
      return;
    }
    submitInFlightRef.current = true;
    setBusy(true);
    setError(null);
    // Hide the sheet, then block the whole screen until the no-show and the refresh settle.
    setSubmittingNoShow(true);
    try {
      await waitForModalDismiss();
      setNoShowLoaderVisible(true);
      await ordersApi.cancelUncollectedPickup(
        order.id,
        reasonId,
        notes.trim() || undefined
      );
      try {
        await onSuccess();
      } catch {
        // A failed refresh must not surface as a no-show error.
      }
    } catch (err: any) {
      // Bring the sheet back with the error so the merchant can retry or close.
      setError(err?.message || t('orders.pickupNoshow.cancelError', 'Could not cancel this pickup'));
    } finally {
      setNoShowLoaderVisible(false);
      setSubmittingNoShow(false);
      setBusy(false);
      submitInFlightRef.current = false;
    }
  };

  return (
    <>
    <Modal
      visible={visible && !submittingNoShow}
      transparent
      animationType="fade"
      onRequestClose={busy ? () => {} : onDismiss}
    >
      <Pressable
        style={{ flex: 1, backgroundColor: '#00000066', justifyContent: 'flex-end' }}
        onPress={busy ? undefined : onDismiss}
      >
        <Pressable
          onPress={(event) => event.stopPropagation()}
          style={{
            backgroundColor: colors.background.paper,
            borderTopLeftRadius: borderRadius.xl,
            borderTopRightRadius: borderRadius.xl,
            padding: spacing.md,
            paddingBottom: insets.bottom + spacing.md,
            maxHeight: '85%',
          }}
        >
          <ScrollView>
            <Text variant="titleLarge">{t('orders.pickupNoshow.title', 'Client pickup')}</Text>
            {(preview?.buyer_reliability ?? order.buyer_reliability) && isCashAtPickupOrder(order) ? (
              <View style={{ marginTop: spacing.xs }}>
                <BuyerReliabilityBadge reliability={preview?.buyer_reliability ?? order.buyer_reliability} />
              </View>
            ) : null}
            <Text variant="bodyMedium" style={{ marginTop: spacing.sm }}>
              {t(
                'orders.pickupNoshow.remindBody',
                'Order #{{orderNumber}} is ready. Send a reminder to come and collect it.',
                { orderNumber: order.order_number }
              )}
            </Text>
            <Button mode="contained" onPress={remind} loading={busy} style={{ marginTop: spacing.md }}>
              {t('orders.pickupNoshow.remind', 'Remind client')}
            </Button>
            {preview?.canCancel ? (
              <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
                <Text variant="bodySmall">
                  {preview.noshowPenalty === 'strike' || isCashAtPickupOrder(order)
                    ? t(
                        'cashAtPickup.noshow.strikeLine',
                        'No fee. Marking this order as a no-show cancels it and records a 90-day no-show strike on the buyer’s account.'
                      )
                    : (preview.depositForfeitAmount ?? 0) > 0
                    ? t(
                        'orders.pickupNoshow.depositLine',
                        "No fee. The client's {{amount}} reservation deposit is kept by Rendasua as the no-show penalty.",
                        {
                          amount: formatMoney(preview.depositForfeitAmount ?? 0, preview.currency),
                        }
                      )
                    : t(
                        'orders.pickupNoshow.feeLine',
                        'Fee {{fee}} ({{percent}}% of the items). You receive {{share}}. The client gets back {{refund}}.',
                        {
                          fee: formatMoney(preview.cancellationFee, preview.currency),
                          share: formatMoney(preview.merchantShare, preview.currency),
                          refund: formatMoney(preview.refundAmount, preview.currency),
                          percent: preview.cancellationFeePercent,
                        }
                      )}
                </Text>
                {reasons.map((reason) => (
                  <Button
                    key={reason.id}
                    mode={reasonId === reason.id ? 'contained' : 'outlined'}
                    onPress={() => setReasonId(reason.id)}
                  >
                    {reason.reason}
                  </Button>
                ))}
                <TextInput
                  mode="outlined"
                  label={t('orders.failPickup.notesOptional', 'Notes (optional)')}
                  value={notes}
                  onChangeText={setNotes}
                />
              </View>
            ) : preview ? (
              <Text variant="bodySmall" style={{ marginTop: spacing.md, color: colors.text.secondary }}>
                {(() => {
                  const countdown = formatNoshowCountdown(preview.opensAt);
                  if (countdown && (preview.noshowPenalty === 'strike' || isCashAtPickupOrder(order))) {
                    return t(
                      'cashAtPickup.noshow.countdown',
                      'Mark No-Show unlocks in {{countdown}}.',
                      { countdown }
                    );
                  }
                  return t(
                    'orders.pickupNoshow.wait',
                    'You can cancel for a no-show after the order has been ready for {{hours}} hours.',
                    { hours: preview.hours }
                  );
                })()}
              </Text>
            ) : null}
            {error ? (
              <Text variant="bodySmall" style={{ color: colors.error.main, marginTop: spacing.sm }}>
                {error}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.md, gap: spacing.sm }}>
              <Button onPress={onDismiss} disabled={busy}>
                {t('common.close', 'Close')}
              </Button>
              {preview?.canCancel ? (
                <Button mode="contained" buttonColor={colors.error.main} onPress={cancelPickup} loading={busy}>
                  {t('orders.pickupNoshow.cancel', 'Cancel — client did not pick up')}
                </Button>
              ) : null}
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
    <ActionLoadingDialog visible={visible && noShowLoaderVisible} action="record_no_show" />
    </>
  );
}
