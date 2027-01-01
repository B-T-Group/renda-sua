import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTranslation } from 'react-i18next';
import { doorstepPendingAgentCopy } from '../../utils/doorstepPayment';

import {
  type CashAtDeliveryOrderLike,
  cashPickupCopy,
  formatCashAmount,
  isCashAtDeliveryOrder,
  resolveClientCashToCollect,
} from '../../utils/cashAtDelivery';

export interface CashAtDeliveryAgentCardProps {
  order: CashAtDeliveryOrderLike & { id: string; current_status?: string | null };
  onUpdated?: () => void | Promise<void>;
}

export const CashAtDeliveryAgentCard: React.FC<CashAtDeliveryAgentCardProps> = ({ order, onUpdated }) => {
  const { i18n } = useTranslation();
  const pendingMobile = Boolean((order as any).cash_delivery_pending_mobile_payment);
  const refresh = React.useRef(onUpdated);
  refresh.current = onUpdated;
  // A declined or expired request does not change the order, so refresh while waiting.
  React.useEffect(() => {
    if (!pendingMobile) return;
    const id = setInterval(() => {
      void refresh.current?.();
    }, 10000);
    return () => clearInterval(id);
  }, [pendingMobile]);
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');
  if (!isCashAtDeliveryOrder(order)) return null;

  const currency = order.currency || 'XAF';
  const status = order.current_status || '';

  const clientCash = resolveClientCashToCollect(order);
  const merchantPaid = Boolean(order.merchant_cash_paid_at);

  if (status === 'assigned_to_agent') {
    const pickupCopy = cashPickupCopy(order, i18n.language);
    return (
      <View style={styles.cardPickup} testID="agent-cash-pickup-card">
        <View style={[styles.headerRow, styles.headerPickup]}>
          <Ionicons name="cash-outline" size={22} color="#B45309" />
          <Text style={styles.titlePickup}>{pickupCopy.title}</Text>
        </View>
        {merchantPaid ? (
          <View style={styles.doneBadge} testID="agent-merchant-cash-confirmed">
            <Ionicons name="checkmark-circle" size={18} color="#047857" />
            <Text style={styles.doneText}>
              {isFr ? 'Paiement en espèces au commerçant confirmé' : 'Merchant cash payment confirmed'}
            </Text>
          </View>
        ) : null}
        <Text style={styles.desc}>{pickupCopy.description}</Text>
      </View>
    );
  }

  const pendingCopy = doorstepPendingAgentCopy(order as any, i18n.language);
  if (pendingCopy) {
    return (
      <View style={styles.cardPickup} testID="agent-cash-delivery-mobile-pending" accessibilityLiveRegion="polite">
        <View style={[styles.headerRow, styles.headerPickup]}>
          <Ionicons name="phone-portrait-outline" size={22} color="#B45309" />
          <Text style={styles.titlePickup}>
            {isFr ? 'Paiement Mobile Money en attente' : 'Mobile Money payment pending'}
          </Text>
        </View>
        <Text style={styles.desc}>{pendingCopy}</Text>
      </View>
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
            {(order as any).cash_delivery_mobile_money_available === true
              ? isFr
                ? 'Encaissez ce montant en espèces ou envoyez une demande Mobile Money au client avant de terminer la livraison.'
                : 'Collect this amount in cash or send the client a Mobile Money request before completing the delivery.'
              : isFr
                ? 'Encaissez ce montant total auprès du client avant de terminer la livraison.'
                : 'Collect this full total in cash from the client before completing the delivery.'}
          </Text>
        </View>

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
  headerPickup: { alignItems: 'flex-start' },
  doneBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  doneText: { color: '#047857', fontWeight: '600', fontSize: 13 },

});
