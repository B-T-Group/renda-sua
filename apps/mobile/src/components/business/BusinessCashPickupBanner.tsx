import React, { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import type { BusinessOrder } from '../../types/business/orders';
import { formatMoney } from '../../utils/money';
import { isCashAtPickupOrder, resolveMerchantCashCollectAmount } from '../../utils/cashAtPickup';
import { BuyerReliabilityBadge } from './BuyerReliabilityBadge';
import { ActionLoadingDialog } from '../feedback/ActionLoadingDialog';

/** iOS freezes if a second Modal presents while another is still dismissing. */
function waitForModalDismiss(ms = 350): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export interface BusinessCashPickupBannerProps {
  order: BusinessOrder;
  acting?: boolean;
  onConfirmCashReceived: () => Promise<void> | void;
  onOpenNoShow: () => void;
}

/**
 * Merchant & delegate Cash at Pickup banner.
 * Shows exact merchant cash total and 0% commission — NEVER shows client service_fee.
 */
export function BusinessCashPickupBanner({
  order,
  acting = false,
  onConfirmCashReceived,
  onOpenNoShow,
}: BusinessCashPickupBannerProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** Confirm tapped: full-screen blocker until the completion and the refresh settle. */
  const [completing, setCompleting] = useState(false);
  const confirmInFlightRef = useRef(false);

  if (!isCashAtPickupOrder(order)) return null;

  const merchantTotal = resolveMerchantCashCollectAmount(order);
  const formattedAmount = formatMoney(merchantTotal, order.currency);
  const isReady = order.current_status === 'ready_for_pickup';
  const isCompleted = order.current_status === 'complete' || Boolean(order.cash_collected_at);

  const handleConfirm = async () => {
    if (confirmInFlightRef.current) return;
    confirmInFlightRef.current = true;
    setConfirmOpen(false);
    try {
      await waitForModalDismiss();
      setCompleting(true);
      try {
        await onConfirmCashReceived();
      } catch {
        // The caller reports its own error (snackbar); never leave an unhandled rejection.
      }
    } finally {
      setCompleting(false);
      confirmInFlightRef.current = false;
    }
  };

  return (
    <View
      testID="business-cash-pickup-banner"
      style={[
        styles.card,
        {
          backgroundColor: colors.background.paper,
          borderColor: colors.success.main,
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.chip, { backgroundColor: colors.success.main + '1F' }]}>
          <MaterialCommunityIcons name="cash" size={16} color={colors.success.main} />
          <Text variant="labelMedium" style={{ color: colors.success.main, fontWeight: '700' }}>
            {t('cashAtPickup.merchant.bannerTitle', 'Collect cash at pickup')}
          </Text>
        </View>
        <View style={[styles.chip, { backgroundColor: colors.primary.main + '18' }]}>
          <Text variant="labelSmall" style={{ color: colors.primary.main, fontWeight: '700' }}>
            {t('cashAtPickup.merchant.zeroCommission', '0% commission')}
          </Text>
        </View>
      </View>

      <Text variant="headlineSmall" style={{ color: colors.text.primary, fontWeight: '700', marginTop: spacing.xs }}>
        {formattedAmount}
      </Text>

      {order.buyer_reliability ? (
        <View style={{ marginTop: spacing.xs }}>
          <BuyerReliabilityBadge reliability={order.buyer_reliability} />
        </View>
      ) : null}

      {isCompleted ? (
        <Text variant="bodySmall" style={{ color: colors.success.main, marginTop: spacing.xs, fontWeight: '600' }}>
          {t('cashAtPickup.merchant.cashCollected', 'Cash received — order completed')}
        </Text>
      ) : null}

      {isReady ? (
        <View style={[styles.actionsColumn, { marginTop: spacing.md }]}>
          <Button
            testID="business-cash-received-cta"
            mode="contained"
            loading={acting}
            disabled={acting || completing}
            onPress={() => setConfirmOpen(true)}
            style={styles.actionButton}
          >
            {t('cashAtPickup.merchant.completeCta', 'Cash received — Complete order')}
          </Button>
          <Button
            testID="business-cash-noshow-cta"
            mode="outlined"
            disabled={acting || completing}
            onPress={onOpenNoShow}
            style={styles.actionButton}
          >
            {t('cashAtPickup.merchant.markNoShowCta', 'Mark No-Show')}
          </Button>
        </View>
      ) : null}

      <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={() => setConfirmOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setConfirmOpen(false)}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.modalCard,
              { backgroundColor: colors.background.paper, borderRadius: borderRadius.lg, padding: spacing.md },
            ]}
          >
            <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
              {t('cashAtPickup.merchant.confirmModalTitle', 'Confirm cash received')}
            </Text>
            <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginTop: spacing.xs }}>
              {t(
                'cashAtPickup.merchant.confirmModalBody',
                'Confirm you received {{amount}} in cash from the customer to complete this order (0% commission).',
                { amount: formattedAmount }
              )}
            </Text>
            <View style={styles.modalActions}>
              <Button mode="text" onPress={() => setConfirmOpen(false)} disabled={acting}>
                {t('common.cancel', 'Cancel')}
              </Button>
              <Button
                testID="business-cash-received-confirm"
                mode="contained"
                loading={acting}
                disabled={acting}
                onPress={handleConfirm}
              >
                {t('cashAtPickup.merchant.confirmModalAction', 'Confirm & Complete')}
              </Button>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
      <ActionLoadingDialog visible={completing} action="complete_cash_pickup" />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5 },
  topRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  // Stacked full-width so long labels (EN "Cash received — Complete order", FR "Espèces reçues — Terminer la commande") never truncate.
  actionsColumn: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  actionButton: { width: '100%' },
  backdrop: {
    flex: 1,
    backgroundColor: '#00000066',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { width: '100%' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 14 },
});
