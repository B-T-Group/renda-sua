import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Text, TextInput } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { agentApi } from '../../services/agentApi';
import type { Order } from '../../types/agent';
import { formatMoney } from '../../utils/money';
import { canDisputeCashStrike, isCashAtPickupOrder } from '../../utils/cashAtPickup';

export interface ClientCashAtPickupCardProps {
  order: Order;
  onDisputeSubmitted?: () => void;
}

export function ClientCashAtPickupCard({ order, onDisputeSubmitted }: ClientCashAtPickupCardProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isCashAtPickupOrder(order)) return null;

  const cashDue = formatMoney(order.total_amount ?? 0, order.currency);
  const isCompleted = order.current_status === 'complete' || Boolean(order.cash_collected_at);
  const showDispute = !submitted && canDisputeCashStrike(order);
  const storeName = order.business_location?.name || order.business?.name;
  const storeAddress = [
    order.business_location?.address?.address_line_1,
    order.business_location?.address?.city,
  ]
    .filter(Boolean)
    .join(', ');
  const deadline = order.pickup_due_at || order.promised_ready_at || order.estimated_delivery_time;

  const handleSubmitDispute = async () => {
    const trimmed = notes.trim();
    if (!trimmed) {
      setError(t('cashAtPickup.dispute.notesRequired', 'Please explain what happened.'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await agentApi.orders.disputeCashPickupStrike(order.id, trimmed);
      setSubmitted(true);
      setDisputeOpen(false);
      onDisputeSubmitted?.();
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : t('cashAtPickup.dispute.submitError', 'Could not submit your dispute.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View
      testID="client-cash-at-pickup-card"
      style={[
        styles.card,
        {
          backgroundColor: colors.background.paper,
          borderColor: colors.success.main + '66',
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={[styles.badge, { backgroundColor: colors.success.main + '1F' }]}>
          <MaterialCommunityIcons name="cash" size={16} color={colors.success.main} />
          <Text variant="labelMedium" style={{ color: colors.success.main, fontWeight: '700' }}>
            {t('cashAtPickup.clientOrder.badge', 'Cash at Pickup · Free ($0 fee)')}
          </Text>
        </View>
      </View>

      <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700', marginTop: spacing.xs }}>
        {isCompleted
          ? t('cashAtPickup.clientOrder.paidCash', 'Paid {{amount}} in cash at pickup', { amount: cashDue })
          : t('cashAtPickup.clientOrder.bringCash', 'Bring {{amount}} in cash', { amount: cashDue })}
      </Text>

      {storeName || storeAddress ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 4 }}>
          {[storeName, storeAddress].filter(Boolean).join(' · ')}
        </Text>
      ) : null}

      {order.eat_in && order.eat_in_table_label ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
          {t('cashAtPickup.clientOrder.tableLabel', 'Table: {{table}}', { table: order.eat_in_table_label })}
        </Text>
      ) : null}

      {!isCompleted && deadline ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 4 }}>
          {t('cashAtPickup.clientOrder.pickupWindow', 'Pickup target: {{time}}', {
            time: new Date(deadline).toLocaleString(),
          })}
        </Text>
      ) : null}

      {submitted ? (
        <Text variant="bodySmall" style={{ color: colors.success.main, marginTop: spacing.sm, fontWeight: '600' }}>
          {t('cashAtPickup.dispute.submitted', 'Your no-show dispute has been submitted for review.')}
        </Text>
      ) : null}

      {showDispute ? (
        <Button
          testID="dispute-cash-strike-button"
          mode="outlined"
          compact
          onPress={() => setDisputeOpen(true)}
          style={{ marginTop: spacing.sm, alignSelf: 'flex-start' }}
        >
          {t('cashAtPickup.dispute.cta', 'Dispute no-show strike')}
        </Button>
      ) : null}

      <Modal visible={disputeOpen} transparent animationType="fade" onRequestClose={() => setDisputeOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setDisputeOpen(false)}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.modalCard,
              { backgroundColor: colors.background.paper, borderRadius: borderRadius.lg, padding: spacing.md },
            ]}
          >
            <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
              {t('cashAtPickup.dispute.modalTitle', 'Dispute no-show strike')}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 4 }}>
              {t(
                'cashAtPickup.dispute.modalBody',
                'Tell us what happened within 24 hours so our team can review this strike.'
              )}
            </Text>
            <TextInput
              testID="dispute-cash-strike-input"
              mode="outlined"
              multiline
              numberOfLines={3}
              value={notes}
              onChangeText={setNotes}
              placeholder={t('cashAtPickup.dispute.placeholder', 'e.g. Store was closed when I arrived')}
              style={{ marginTop: spacing.sm }}
            />
            {error ? (
              <Text variant="bodySmall" style={{ color: colors.error.main, marginTop: 6 }}>
                {error}
              </Text>
            ) : null}
            <View style={styles.modalActions}>
              <Button mode="text" onPress={() => setDisputeOpen(false)} disabled={submitting}>
                {t('common.cancel', 'Cancel')}
              </Button>
              <Button
                testID="dispute-cash-strike-submit"
                mode="contained"
                loading={submitting}
                disabled={submitting}
                onPress={handleSubmitDispute}
              >
                {t('cashAtPickup.dispute.submit', 'Submit dispute')}
              </Button>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  backdrop: {
    flex: 1,
    backgroundColor: '#00000066',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { width: '100%' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 },
});
