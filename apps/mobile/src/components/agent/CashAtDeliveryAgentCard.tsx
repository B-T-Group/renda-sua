import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Snackbar } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { agentApi } from '../../services/agentApi';
import {
  type CashAtDeliveryOrderLike,
  formatCashAmount,
  isCashAtDeliveryOrder,
  resolveClientCashToCollect,
  resolveMerchantCashAmount,
} from '../../utils/cashAtDelivery';

export interface CashAtDeliveryAgentCardProps {
  order: CashAtDeliveryOrderLike & { id: string; current_status?: string | null };
  onUpdated?: () => void | Promise<void>;
}

function errorMessage(err: unknown, fallback: string): string {
  const anyErr = err as { response?: { data?: { message?: unknown } }; message?: unknown } | null;
  const data = anyErr?.response?.data?.message;
  if (typeof data === 'string' && data.trim()) return data;
  if (Array.isArray(data) && typeof data[0] === 'string') return data[0];
  if (typeof anyErr?.message === 'string' && anyErr.message.trim()) return anyErr.message;
  return fallback;
}

export const CashAtDeliveryAgentCard: React.FC<CashAtDeliveryAgentCardProps> = ({
  order,
  onUpdated,
}) => {
  const { i18n } = useTranslation();
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Set once the server accepted the confirmation, so the card reflects it even
  // if the refreshed order has not arrived yet.
  const [confirmedLocally, setConfirmedLocally] = useState(false);

  if (!isCashAtDeliveryOrder(order)) return null;

  const currency = order.currency || 'XAF';
  const status = order.current_status || '';
  const merchantCash = resolveMerchantCashAmount(order);
  const clientCash = resolveClientCashToCollect(order);
  const merchantPaid = Boolean(order.merchant_cash_paid_at) || confirmedLocally;

  const handleConfirmMerchantPaid = async () => {
    setBusy(true);
    setError(null);
    try {
      await agentApi.orders.confirmMerchantCashPaidByAgent(order.id);
      setConfirmedLocally(true);
      setToast(
        isFr
          ? 'Paiement en espèces au commerçant confirmé'
          : 'Merchant cash payment confirmed'
      );
      await onUpdated?.();
    } catch (err: unknown) {
      const msg = errorMessage(
        err,
        isFr ? 'Erreur lors de la confirmation.' : 'Failed to confirm payment.'
      );
      setError(msg);
      setToast(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleCollectAndComplete = async () => {
    setBusy(true);
    setError(null);
    try {
      await agentApi.orders.collectClientCashAndCompleteDelivery(order.id);
      setToast(
        isFr ? 'Encaissement confirmé, livraison terminée' : 'Cash collected, delivery completed'
      );
      await onUpdated?.();
    } catch (err: unknown) {
      const msg = errorMessage(
        err,
        isFr ? 'Erreur lors de la finalisation.' : 'Failed to complete delivery.'
      );
      setError(msg);
      setToast(msg);
    } finally {
      setBusy(false);
    }
  };

  const snackbar = (
    <Snackbar
      visible={!!toast}
      onDismiss={() => setToast(null)}
      duration={4000}
      testID="agent-cash-toast"
    >
      {toast ?? ''}
    </Snackbar>
  );

  if (status === 'assigned_to_agent') {
    const formattedX = formatCashAmount(merchantCash, currency, isFr);
    return (
      <>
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
            <View style={styles.doneBadge} testID="agent-merchant-cash-confirmed">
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
        {snackbar}
      </>
    );
  }

  if (status === 'out_for_delivery' || status === 'awaiting_client_confirmation') {
    const formattedY = formatCashAmount(clientCash, currency, isFr);
    return (
      <>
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
        {snackbar}
      </>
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
