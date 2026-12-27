import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { useStore } from '@/stores/RootStore';
import { useUserCurrency } from '@/hooks/useUserCurrency';
import { formatCurrency } from '@/utils/formatters';
import {
  businessReferralPayoutSchedule,
  payoutCountryCode,
  referralEarningsExample,
} from '@/utils/businessReferralPayoutSchedule';
import { SalePercentPayoutVector } from '@/components/illustrations/BusinessReferralPayoutVectors';

export const BusinessReferralPayoutsSection = observer(
  function BusinessReferralPayoutsSection() {
    const { t, i18n } = useTranslation();
    const { market } = useStore();
    const { country: accountCountry } = useUserCurrency();
    const { colors, spacing, borderRadius } = useTheme();
    const { currency } = businessReferralPayoutSchedule(
      payoutCountryCode(accountCountry, market.selectedCountryCode)
    );
    const example = referralEarningsExample(currency);
    return (
      <View style={{ marginBottom: spacing.md }}>
        <Text
          variant="titleMedium"
          style={{ color: colors.text.primary, fontWeight: '700', marginBottom: spacing.sm }}
        >
          {t('agent.businessReferrals.payouts.sectionTitle', 'How you get paid')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              borderRadius: borderRadius.md,
              padding: spacing.md,
            },
          ]}
        >
          <SalePercentPayoutVector />
          <Text
            variant="titleSmall"
            style={{ color: colors.text.primary, fontWeight: '700', marginTop: spacing.sm }}
          >
            {t('agent.businessReferrals.payouts.percentTitle', 'Every completed sale')}
          </Text>
          <Text
            variant="titleSmall"
            style={{ color: colors.success.main, fontWeight: '700', marginTop: 4, textAlign: 'center' }}
          >
            {t('agent.businessReferrals.payouts.percentAmount', '10% of Rendasua’s net profit')}
          </Text>
          <Text
            variant="bodyMedium"
            style={{ color: colors.text.secondary, marginTop: 6, textAlign: 'center' }}
          >
            {t(
              'agent.businessReferrals.payouts.percentBody',
              'For example, if Rendasua’s net profit on a sale is {{profit}}, you earn {{earn}}.',
              {
                profit: formatCurrency(example.netProfit, currency, i18n.language),
                earn: formatCurrency(example.earn, currency, i18n.language),
              }
            )}
          </Text>
        </View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    alignItems: 'center',
  },
});
