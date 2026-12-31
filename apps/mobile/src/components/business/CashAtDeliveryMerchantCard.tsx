import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { agentApi } from '../../services/agentApi';
import {
  type CashAtDeliveryOrderLike,
  formatCashAmount,
  isCashAtDeliveryOrder,
  resolveMerchantCashAmount,
} from '../../utils/cashAtDelivery';

export interface CashAtDeliveryMerchantCardProps {
  order: CashAtDeliveryOrderLike & { id: string; current_status?: string | null };
  onUpdated?: () => void | Promise<void>;
}

export const CashAtDeliveryMerchantCard: React.FC<CashAtDeliveryMerchantCardProps> = ({
  order,
  onUpdated,
}) => {
  const { i18n } = useTranslation();
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isCashAtDeliveryOrder(order)) return null;

  const currency = order.currency || 'XAF';
  const merchantCash = resolveMerchantCashAmount(order);
  const formattedX = formatCashAmount(merchantCash, currency, isFr);
  const received = Boolean(order.merchant_cash_received_at);
  const canConfirm =
    !received &&
    ['assigned_to_agent', 'picked_up', 'out_for_delivery', 'complete'].includes(
      order.current_status || ''
    );

  const handleConfirmReceived = async () => {
    setBusy(true);
    setError(null);
    try {
      await agentApi.orders.confirmMerchantCashReceived(order.id);
      await onUpdated?.();
    } catch (err: any) {
      setError(
        err?.message ||
          (isFr ? 'Impossible de confirmer la réception.' : 'Could not confirm cash receipt.')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card} testID="merchant-cash-delivery-card">
      <View style={styles.headerRow}>
        <Ionicons name="cash-outline" size={22} color="#047857" />
        <Text style={styles.title}>
          {isFr
            ? `Vous recevrez ${formattedX} en espèces du livreur`
            : `You’ll receive ${formattedX} in cash from the agent`}
        </Text>
      </View>
      <Text style={styles.desc}>
        {isFr
          ? 'Le livreur interne Rendasua vous règle vos gains en espèces au retrait de la commande.'
          : 'The internal Rendasua delivery agent pays your earnings in cash when picking up the order.'}
      </Text>
      {received ? (
        <View style={styles.doneBadge}>
          <Ionicons name="checkmark-circle" size={18} color="#047857" />
          <Text style={styles.doneText}>
            {isFr ? 'Réception en espèces confirmée' : 'Cash receipt confirmed'}
          </Text>
        </View>
      ) : canConfirm ? (
        <TouchableOpacity
          style={styles.button}
          onPress={handleConfirmReceived}
          disabled={busy}
          testID="merchant-confirm-cash-received-btn"
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>
              {isFr ? 'Confirmer la réception en espèces' : 'Confirm cash received'}
            </Text>
          )}
        </TouchableOpacity>
      ) : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginVertical: 10,
    gap: 8,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: '700', color: '#065F46' },
  desc: { fontSize: 13, color: '#374151', lineHeight: 18 },
  button: {
    backgroundColor: '#047857',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  doneBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  doneText: { color: '#047857', fontWeight: '600', fontSize: 13 },
  errorText: { color: '#DC2626', fontSize: 13 },
});
