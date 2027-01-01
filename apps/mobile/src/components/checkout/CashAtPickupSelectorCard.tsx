import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import type { CheckoutBlocker, CheckoutPaymentMethod } from '../../types/checkout';
import { formatMoney } from '../../utils/money';
import { getCashAtPickupBlockerCopy } from '../../utils/cashAtPickup';
import { getOnlinePaymentCopy, type OnlinePaymentMethod } from '../../utils/onlinePaymentCopy';

export interface CashAtPickupSelectorCardProps {
  selectedMethod: CheckoutPaymentMethod;
  onSelectMethod: (method: CheckoutPaymentMethod) => void;
  cashEligible: boolean;
  cashOnlyMarket: boolean;
  hasActiveOnlineRail: boolean;
  onlineMethod?: OnlinePaymentMethod;
  /** True for the Mobile Money pickup flow, which pays at the store. */
  mobileMoneyAtPickup?: boolean;
  maxCashOrderAmount?: number | null;
  currency?: string;
  blocker?: CheckoutBlocker | null;
}

export function CashAtPickupSelectorCard({
  selectedMethod,
  onSelectMethod,
  cashEligible,
  cashOnlyMarket,
  hasActiveOnlineRail,
  onlineMethod,
  mobileMoneyAtPickup = false,
  maxCashOrderAmount,
  currency = 'XAF',
  blocker,
}: CashAtPickupSelectorCardProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();

  if (!cashEligible && !cashOnlyMarket) return null;

  const showOnlineOption = hasActiveOnlineRail && !cashOnlyMarket;
  const cashSelected = cashOnlyMarket || selectedMethod === 'cash_at_pickup';
  const blockerCopy = getCashAtPickupBlockerCopy(blocker, t);
  const onlineCopy =
    onlineMethod === 'MOBILE_MONEY' && mobileMoneyAtPickup
      ? {
          label: t(
            'checkoutPaymentChoices.pickupMobileMoney',
            'Pay with Mobile Money at pickup'
          ),
          description: t(
            'checkoutPaymentChoices.pickupMobileMoneyDesc',
            'When your order is ready, pay in the app with Mobile Money and collect your order from the store.'
          ),
        }
      : getOnlinePaymentCopy(onlineMethod, t);

  return (
    <View
      testID="cash-at-pickup-selector-card"
      style={[
        styles.card,
        {
          backgroundColor: colors.background.paper,
          borderColor: colors.border,
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700', marginBottom: spacing.sm }}>
        {t('cashAtPickup.checkout.title', 'How would you like to pay?')}
      </Text>

      {showOnlineOption ? (
        <Pressable
          testID="payment-option-online"
          accessibilityRole="radio"
          accessibilityState={{ selected: !cashSelected }}
          onPress={() => onSelectMethod('online')}
          style={[
            styles.optionRow,
            {
              borderColor: !cashSelected ? colors.primary.main : colors.border,
              backgroundColor: !cashSelected ? colors.background.default : colors.background.paper,
              borderRadius: borderRadius.md,
              padding: spacing.sm,
              marginBottom: spacing.sm,
            },
          ]}
        >
          <MaterialCommunityIcons
            name={!cashSelected ? 'radiobox-marked' : 'radiobox-blank'}
            size={20}
            color={!cashSelected ? colors.primary.main : colors.text.secondary}
          />
          <View style={styles.optionText}>
            <Text variant="bodyMedium" style={{ color: colors.text.primary, fontWeight: '600' }}>
              {onlineCopy?.label ?? t('cashAtPickup.checkout.onlineLabel', 'Online Payment')}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {onlineCopy?.description ?? t('cashAtPickup.checkout.onlineDesc', 'Pay in-app with Mobile Money or card')}
            </Text>
          </View>
        </Pressable>
      ) : null}

      <Pressable
        testID="payment-option-cash-at-pickup"
        accessibilityRole="radio"
        accessibilityState={{ selected: cashSelected }}
        onPress={() => onSelectMethod('cash_at_pickup')}
        style={[
          styles.optionRow,
          {
            borderColor: cashSelected ? colors.success.main : colors.border,
            backgroundColor: cashSelected ? colors.background.default : colors.background.paper,
            borderRadius: borderRadius.md,
            padding: spacing.sm,
          },
        ]}
      >
        <MaterialCommunityIcons
          name={cashSelected ? 'radiobox-marked' : 'radiobox-blank'}
          size={20}
          color={cashSelected ? colors.success.main : colors.text.secondary}
        />
        <View style={styles.optionText}>
          <View style={styles.optionTitleRow}>
            <Text variant="bodyMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
              {onlineMethod === 'MOBILE_MONEY' && mobileMoneyAtPickup
                ? t('checkoutPaymentChoices.cashPickup', 'Cash at pickup')
                : t('cashAtPickup.checkout.cashLabel', 'Cash at Pickup')}
            </Text>
            <View style={[styles.freePill, { backgroundColor: colors.success.main + '1F' }]}>
              <Text variant="labelSmall" style={{ color: colors.success.main, fontWeight: '700' }}>
                {t('cashAtPickup.checkout.freeBadge', 'Free · $0 fee')}
              </Text>
            </View>
          </View>
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
            {t(
              'cashAtPickup.checkout.cashDesc',
              'Pay cash directly at the store — $0 commission and $0 service fee.'
            )}
          </Text>
          {maxCashOrderAmount != null && maxCashOrderAmount > 0 ? (
            <Text variant="labelSmall" style={{ color: colors.text.secondary, marginTop: 4 }}>
              {t('cashAtPickup.checkout.maxAmountHint', 'Store cash limit: {{amount}}', {
                amount: formatMoney(maxCashOrderAmount, currency),
              })}
            </Text>
          ) : null}
        </View>
      </Pressable>

      {cashSelected ? (
        <View
          testID="cash-at-pickup-noshow-reminder"
          style={[
            styles.noticeBox,
            {
              backgroundColor: colors.background.default,
              borderColor: colors.border,
              borderRadius: borderRadius.md,
              padding: spacing.sm,
              marginTop: spacing.sm,
            },
          ]}
        >
          <MaterialCommunityIcons name="information-outline" size={16} color={colors.text.secondary} />
          <Text variant="bodySmall" style={{ color: colors.text.secondary, flex: 1 }}>
            {t(
              'cashAtPickup.checkout.noShowReminder',
              'Please collect your order on time. Repeated no-shows may temporarily pause Cash at Pickup.'
            )}
          </Text>
        </View>
      ) : null}

      {blockerCopy ? (
        <View
          testID="cash-at-pickup-blocker"
          style={[
            styles.noticeBox,
            {
              backgroundColor: colors.error.main + '14',
              borderColor: colors.error.main,
              borderRadius: borderRadius.md,
              padding: spacing.sm,
              marginTop: spacing.sm,
            },
          ]}
        >
          <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.error.main} />
          <View style={{ flex: 1 }}>
            <Text variant="labelMedium" style={{ color: colors.error.main, fontWeight: '700' }}>
              {blockerCopy.title}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.primary, marginTop: 2 }}>
              {blockerCopy.body}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  optionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderWidth: 1.5 },
  optionText: { flex: 1 },
  optionTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  freePill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  noticeBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderWidth: 1 },
});
