import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import {
  normalizeCommissionPricingMode,
  type CommissionPricingMode,
} from '../../../utils/buyerPrice';
import {
  commissionExampleCurrency,
  formatCommissionRate,
} from '../../../utils/commissionExample';
import {
  CommissionModeChoices,
  useCommissionLocationPricing,
} from '../CommissionModeChoices';

export interface CommissionModelSetupStepProps {
  value: CommissionPricingMode;
  onChange: (mode: CommissionPricingMode) => void;
  isRestaurant: boolean;
  commissionPercent: number;
  currency: string;
  countryName?: string | null;
  countryCode?: string | null;
  prefilledFromPrimaryName?: string | null;
  onPressChangeRestaurant?: () => void;
  disabled?: boolean;
}

export function CommissionModelSetupStep({
  value,
  onChange,
  isRestaurant,
  commissionPercent: providedPercent,
  currency: providedCurrency,
  countryCode,
  countryName,
  prefilledFromPrimaryName,
  onPressChangeRestaurant,
  disabled = false,
}: CommissionModelSetupStepProps) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius, spacing } = useTheme();
  const selected = normalizeCommissionPricingMode(value);
  const pricing = useCommissionLocationPricing({
    country: countryCode,
    isRestaurant,
    currency: countryCode
      ? commissionExampleCurrency(countryCode)
      : providedCurrency,
    ...(countryCode !== undefined
      ? {}
      : { commissionPercent: providedPercent }),
  });
  const commissionPercent = pricing.rate;
  const currency = pricing.currency;
  const displayedRate =
    commissionPercent == null
      ? '—'
      : formatCommissionRate(commissionPercent, i18n?.language);

  const typeLabel = isRestaurant
    ? t('locationSetup.commission.typeRestaurant', 'Restaurant')
    : t('locationSetup.commission.typeRetail', 'Retail / other');

  const rateSummary = countryName
    ? t(
        'locationSetup.commission.ratePillWithCountry',
        '{{type}} · {{rate}}% commission · {{country}}',
        { type: typeLabel, rate: displayedRate, country: countryName }
      )
    : t(
        'locationSetup.commission.ratePill',
        '{{type}} · {{rate}}% commission',
        { type: typeLabel, rate: displayedRate }
      );

  return (
    <View style={styles.root}>
      {prefilledFromPrimaryName ? (
        <View
          style={[
            styles.prefillBanner,
            {
              backgroundColor: colors.primarySubtle,
              borderRadius: borderRadius.md,
              marginBottom: spacing.sm,
            },
          ]}
          testID="commission-primary-prefill-banner"
        >
          <MaterialCommunityIcons
            name="content-copy"
            size={16}
            color={colors.primary.main}
            style={styles.prefillIcon}
          />
          <View style={styles.flex}>
            <Text
              variant="labelMedium"
              style={[styles.bold, { color: colors.primary.main }]}
            >
              {t(
                'locationSetup.prefilledFromPrimary',
                'Prefilled from your primary location — change if needed'
              )}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {prefilledFromPrimaryName}
            </Text>
          </View>
        </View>
      ) : null}

      <View
        style={[
          styles.ratePill,
          {
            backgroundColor: colors.background.default,
            borderRadius: borderRadius.md,
            borderColor: colors.divider,
          },
        ]}
        testID="commission-rate-pill"
      >
        <Text
          variant="labelMedium"
          style={[styles.bold, styles.flex, { color: colors.text.primary }]}
        >
          {rateSummary}
        </Text>
        {onPressChangeRestaurant ? (
          <Pressable
            onPress={onPressChangeRestaurant}
            disabled={disabled}
            accessibilityRole="button"
            testID="commission-change-restaurant"
          >
            <Text
              variant="labelMedium"
              style={[styles.bold, { color: colors.primary.main }]}
            >
              {t('common.change', 'Change')}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <CommissionModeChoices
        value={selected}
        onChange={onChange}
        country={countryCode}
        currency={currency}
        isRestaurant={isRestaurant}
        commissionPercent={commissionPercent}
        disabled={disabled}
        testIDs={{
          added_to_price: 'setup-commission-added',
          included_in_price: 'setup-commission-included',
        }}
      />

      <Text
        variant="bodySmall"
        style={[
          styles.footnote,
          { color: colors.text.secondary, marginTop: spacing.sm },
        ]}
      >
        {t(
          'locationSetup.commission.footnote',
          'Example prices before taxes. Change this anytime in Location settings.'
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%' },
  flex: { flex: 1 },
  bold: { fontFamily: fontFamily.bold },
  prefillBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
  },
  prefillIcon: { marginTop: 2 },
  ratePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  footnote: { lineHeight: 18 },
});
