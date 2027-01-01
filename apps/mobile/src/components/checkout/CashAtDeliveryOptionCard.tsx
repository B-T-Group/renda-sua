import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { CheckoutPaymentMethod } from '../../types/checkout';
import { getCashAtDeliveryCapReason } from '../../utils/cashAtDelivery';
import { getOnlinePaymentCopy, type OnlinePaymentMethod } from '../../utils/onlinePaymentCopy';
import {
  visibleMobileMoneyDeliveryTimings,
  type MobileMoneyDeliveryChoice,
  type MobileMoneyDeliveryTiming,
} from '../../utils/checkoutPaymentChoices';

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
  /** Mobile Money delivery: combine timing and payment method into one list. */
  mobileMoneyChoice?: MobileMoneyDeliveryChoice;
  onSelectMobileMoneyTiming?: (timing: MobileMoneyDeliveryTiming) => void;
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
  mobileMoneyChoice,
  onSelectMobileMoneyTiming,
}) => {
  const { t, i18n } = useTranslation();
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');

  const unified = onlineMethod === 'MOBILE_MONEY' ? mobileMoneyChoice : undefined;
  const showCash = onlineMethod !== 'STRIPE' && (eligible || maxExceeded);
  if (!showCash && !(unified && hasActiveOnlineRail && visibleMobileMoneyDeliveryTimings(unified).length > 0)) return null;
  const onlineCopy = getOnlinePaymentCopy(onlineMethod, t);

  const isCashSelected =
    value === 'cash_at_delivery' && eligible && onlineMethod !== 'STRIPE';
  const capReason =
    maxExceeded && maxOrderAmount != null && maxOrderAmount > 0
      ? getCashAtDeliveryCapReason(maxOrderAmount, currency, isFr)
      : null;

  return (
    <View style={styles.container} testID="cash-at-delivery-option-card">
      <Text style={styles.sectionTitle}>
        {isFr ? 'Mode de paiement' : 'Payment method'}
      </Text>

      {hasActiveOnlineRail && unified
        ? visibleMobileMoneyDeliveryTimings(unified).map((timing) => {
            const selectedTiming =
              unified.payTiming === 'pay_at_delivery' ? 'pay_at_delivery' : 'pay_now';
            const selected = !isCashSelected && selectedTiming === timing;
            let label: string;
            let description: string;
            if (unified.payAfterConfirm) {
              label = t(
                'checkoutPaymentChoices.payAfter',
                'Pay with Mobile Money after confirmation'
              );
              description = t(
                'checkoutPaymentChoices.payAfterDesc',
                'The store confirms your order first. Then approve the Mobile Money payment request on your phone.'
              );
            } else if (timing === 'pay_at_delivery') {
              label = t(
                'checkoutPaymentChoices.deliveryLater',
                'Pay with Mobile Money on delivery'
              );
              description = unified.hasDeposit
                ? t(
                    'checkoutPaymentChoices.deliveryLaterDepositDesc',
                    'Pay a deposit now. When the agent arrives, approve the Mobile Money payment for the remaining amount.'
                  )
                : t(
                    'checkoutPaymentChoices.deliveryLaterDesc',
                    'When the agent arrives, approve the Mobile Money payment request on your phone.'
                  );
            } else {
              label = t('checkoutPaymentChoices.deliveryNow', 'Pay now with Mobile Money');
              description = t(
                'checkoutPaymentChoices.deliveryNowDesc',
                'Pay in the app before delivery'
              );
            }
            return (
              <TouchableOpacity
                key={timing}
                style={[styles.card, selected && styles.cardSelected]}
                onPress={() => {
                  if (disabled) return;
                  onChange('online');
                  if (unified.canChooseTiming) onSelectMobileMoneyTiming?.(timing);
                }}
                disabled={disabled}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled }}
                testID={
                  timing === 'pay_at_delivery'
                    ? 'payment-option-mobile-money-at-delivery'
                    : 'payment-option-online-delivery'
                }
              >
                <Ionicons
                  name={selected ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={selected ? '#0A4FB5' : '#6B7280'}
                />
                <View style={styles.cardBody}>
                  <Text style={styles.cardTitle}>{label}</Text>
                  <Text style={styles.cardSub}>{description}</Text>
                </View>
              </TouchableOpacity>
            );
          })
        : null}

      {hasActiveOnlineRail && !unified ? (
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

      {showCash ? (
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
                {t('checkoutPaymentChoices.unifiedDelivery', 'Pay on delivery')}
              </Text>
            </View>
            <Text style={styles.cardSub}>
              {capReason
                ? capReason
                : isFr
                  ? t('checkoutPaymentChoices.unifiedDeliveryDesc', 'Payez le livreur en espèces ou par Mobile Money à la livraison.')
                  : t('checkoutPaymentChoices.unifiedDeliveryDesc', 'Pay the courier in cash or Mobile Money on delivery.')}
            </Text>
          </View>
        </TouchableOpacity>
      ) : null}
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
