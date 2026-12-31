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

export interface CashAtDeliveryAgentCardProps {
  order: CashAtDeliveryOrderLike & { id: string; current_status?: string | null };
  onUpdated?: () => void | Promise<void>;
}

export const CashAtDeliveryAgentCard: React.FC<CashAtDeliveryAgentCardProps> = ({
  order,
  onUpdated,
}) => {
  const { i18n } = useTranslation();
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isCashAtDeliveryOrder(order)) return null;

  const currency = order.currency || 'XAF';
  const status = order.current_status || '';
  const merchantCash = resolveMerchantCashAmount(order);
  const clientCash = Number(order.total_amount) || 0;
  const merchantPaid = Boolean(order.merchant_cash_paid_at);

  const handleConfirmMerchantPaid = async () => {
    setBusy(true);
    setError(null);
    try {
      await agentApi.orders.confirmMerchantCashPaidByAgent(order.id);
      await onUpdated?.();
    } catch (err: any) {
      setError(err?.message || (isFr ? 'Erreur lors de la confirmation.' : 'Failed to confirm payment.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCollectAndComplete = async () => {
    setBusy(true);
    setError(null);
    try {
      await agentApi.orders.collectClientCashAndCompleteDelivery(order.id);
      await onUpdated?.();
    } catch (err: any) {
      setError(err?.message || (isFr ? 'Erreur lors de la finalisation.' : 'Failed to complete delivery.'));
    } finally {
      setBusy(false);
    }
  };

  if (status === 'assigned_to_agent') {
    const formattedX = formatCashAmount(merchantCash, currency, isFr);
    return (
      <View style={styles.cardPickup} testID="agent-cash-pickup-card">
        <View style={styles.headerRow}>
          <Ionicons name="cash-outline" size={22} color="#B45309" />
          <Text style={styles.titlePickup}>
            {isFr
              ? `Payez ${formattedX} en espèces au commerçant`
              : `Pay the merchant ${formattedX} in cash`}
          </Text>
        </View>
        <Text style={styles.desc}>
          {isFr
            ? 'Remettez exactement ce montant en espèces au commerçant lors du retrait, puis confirmez ci-dessous.'
            : 'Hand this exact cash amount to the merchant at pickup, then confirm below.'}
        </Text>
        {merchantPaid ? (
          <View style={styles.doneBadge}>
            <Ionicons name="checkmark-circle" size={18} color="#047857" />
            <Text style={styles.doneText}>
              {isFr ? 'Paiement en espèces au commerçant confirmé' : 'Merchant cash payment confirmed'}
            </Text>
          </View>
        ) : (
          <TouchableOpacity
            style={styles.buttonPickup}
            onPress={handleConfirmMerchantPaid}
            disabled={busy}
            testID="agent-confirm-merchant-cash-btn"
          >
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>
                {isFr ? 'Confirmer le paiement en espèces' : 'Confirm cash paid'}
              </Text>
            )}
          </TouchableOpacity>
        )}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    );
  }

  if (status === 'out_for_delivery' || status === 'awaiting_client_confirmation') {
    const formattedY = formatCashAmount(clientCash, currency, isFr);
    return (
      <View style={styles.cardDelivery} testID="agent-cash-delivery-card">
        <View style={styles.headerRow}>
          <Ionicons name="wallet-outline" size={22} color="#047857" />
          <Text style={styles.titleDelivery}>
            {isFr
              ? `Encaissez ${formattedY} en espèces`
              : `Collect ${formattedY} in cash`}
          </Text>
        </View>
        <Text style={styles.desc}>
          {isFr
            ? 'Encaissez ce montant total auprès du client avant de terminer la livraison.'
            : 'Collect this full total in cash from the client before completing the delivery.'}
        </Text>
        <TouchableOpacity
          style={styles.buttonDelivery}
          onPress={handleCollectAndComplete}
          disabled={busy}
          testID="agent-collect-cash-complete-btn"
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>
              {isFr
                ? 'Confirmer l’encaissement et terminer la livraison'
                : 'Confirm cash collected & complete delivery'}
            </Text>
          )}
        </TouchableOpacity>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    );
  }

  return null;
};

const styles = StyleSheet.create({
  cardPickup: {
    backgroundColor: '#FFFBEB',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginVertical: 10,
    gap: 8,
  },
  cardDelivery: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginVertical: 10,
    gap: 8,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titlePickup: { flex: 1, fontSize: 16, fontWeight: '700', color: '#92400E' },
  titleDelivery: { flex: 1, fontSize: 16, fontWeight: '700', color: '#065F46' },
  desc: { fontSize: 13, color: '#374151', lineHeight: 18 },
  buttonPickup: {
    backgroundColor: '#B45309',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonDelivery: {
    backgroundColor: '#047857',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  doneBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  doneText: { color: '#047857', fontWeight: '600', fontSize: 13 },
  errorText: { color: '#DC2626', fontSize: 13 },
});
