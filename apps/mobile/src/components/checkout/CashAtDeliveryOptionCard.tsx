import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { CheckoutPaymentMethod } from '../../types/checkout';
import { getCashAtDeliveryCapReason } from '../../utils/cashAtDelivery';
import { getOnlinePaymentCopy, type OnlinePaymentMethod } from '../../utils/onlinePaymentCopy';

export interface CashAtDeliveryOptionCardProps {
  value: CheckoutPaymentMethod;
  onChange: (next: CheckoutPaymentMethod) => void;
  eligible: boolean;
  maxExceeded?: boolean;
  maxOrderAmount?: number | null;
  currency?: string;
  hasActiveOnlineRail?: boolean;
  onlineMethod?: OnlinePaymentMethod;
  disabled?: boolean;
}

export const CashAtDeliveryOptionCard: React.FC<CashAtDeliveryOptionCardProps> = ({
  value,
  onChange,
  eligible,
  maxExceeded = false,
  maxOrderAmount,
  currency = 'XAF',
  hasActiveOnlineRail = true,
  onlineMethod,
  disabled = false,
}) => {
  const { t, i18n } = useTranslation();
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');

  if (!eligible && !maxExceeded) return null;
  const onlineCopy = getOnlinePaymentCopy(onlineMethod, t);

  const isCashSelected = value === 'cash_at_delivery' && eligible;
  const capReason =
    maxExceeded && maxOrderAmount != null && maxOrderAmount > 0
      ? getCashAtDeliveryCapReason(maxOrderAmount, currency, isFr)
      : null;

  return (
    <View style={styles.container} testID="cash-at-delivery-option-card">
      <Text style={styles.sectionTitle}>
        {isFr ? 'Mode de paiement' : 'Payment method'}
      </Text>

      {hasActiveOnlineRail ? (
        <TouchableOpacity
          style={[styles.card, !isCashSelected && styles.cardSelected]}
          onPress={() => !disabled && onChange('online')}
          disabled={disabled}
          accessibilityRole="radio"
          accessibilityState={{ checked: !isCashSelected }}
          testID="payment-option-online-delivery"
        >
          <Ionicons
            name={!isCashSelected ? 'radio-button-on' : 'radio-button-off'}
            size={20}
            color={!isCashSelected ? '#0A4FB5' : '#6B7280'}
          />
          <View style={styles.cardBody}>
            <Text style={styles.cardTitle}>
              {onlineCopy?.label ?? (isFr ? 'Paiement en ligne' : 'Pay online')}
            </Text>
            <Text style={styles.cardSub}>
              {onlineCopy?.description ??
                (isFr
                  ? 'Payez directement depuis l’application.'
                  : 'Pay directly in the app.')}
            </Text>
          </View>
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        style={[
          styles.card,
          isCashSelected && styles.cardSelected,
          (!eligible || disabled) && styles.cardDisabled,
        ]}
        onPress={() => {
          if (eligible && !disabled) onChange('cash_at_delivery');
        }}
        disabled={!eligible || disabled}
        accessibilityRole="radio"
        accessibilityState={{ checked: isCashSelected, disabled: !eligible || disabled }}
        testID="payment-option-cash-at-delivery"
      >
        <Ionicons
          name={isCashSelected ? 'radio-button-on' : 'radio-button-off'}
          size={20}
          color={isCashSelected ? '#0A4FB5' : '#9CA3AF'}
        />
        <View style={styles.cardBody}>
          <View style={styles.titleRow}>
            <Ionicons
              name="cash-outline"
              size={18}
              color={eligible ? '#047857' : '#9CA3AF'}
            />
            <Text style={[styles.cardTitle, !eligible && styles.textDisabled]}>
              {isFr
                ? 'Paiement en espèces à la livraison'
                : 'Cash at delivery'}
            </Text>
          </View>
          <Text style={styles.cardSub}>
            {capReason
              ? capReason
              : isFr
                ? 'Réglez le montant total en espèces à la livraison. Aucun numéro de téléphone requis.'
                : 'Pay the full order total in cash when your order arrives. No phone number required.'}
          </Text>
        </View>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { marginVertical: 12, gap: 10 },
  sectionTitle: { fontSize: 14, fontWeight: '600', color: '#374151', marginBottom: 2 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  cardSelected: {
    borderColor: '#0A4FB5',
    borderWidth: 2,
    backgroundColor: '#EFF6FF',
  },
  cardDisabled: {
    backgroundColor: '#F9FAFB',
    borderColor: '#E5E7EB',
    opacity: 0.75,
  },
  cardBody: { flex: 1, gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { fontSize: 15, fontWeight: '600', color: '#111827' },
  textDisabled: { color: '#6B7280' },
  cardSub: { fontSize: 13, color: '#4B5563', lineHeight: 18 },
});
