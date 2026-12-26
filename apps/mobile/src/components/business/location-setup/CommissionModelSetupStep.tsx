import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { RadioButton, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import { earnMoney } from '../../../utils/agentHomeMode';
import {
  computePriceEntryBreakdown,
  normalizeCommissionPricingMode,
  type CommissionPricingMode,
} from '../../../utils/buyerPrice';
import { samplePriceForCurrency } from '../../../utils/locationSetupHelpers';

export interface CommissionModelSetupStepProps {
  value: CommissionPricingMode;
  onChange: (mode: CommissionPricingMode) => void;
  isRestaurant: boolean;
  commissionPercent: number;
  currency: string;
  countryName?: string | null;
  prefilledFromPrimaryName?: string | null;
  onPressChangeRestaurant?: () => void;
  disabled?: boolean;
}

export function CommissionModelSetupStep({
  value,
  onChange,
  isRestaurant,
  commissionPercent,
  currency,
  countryName,
  prefilledFromPrimaryName,
  onPressChangeRestaurant,
  disabled = false,
}: CommissionModelSetupStepProps) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius, spacing } = useTheme();
  const selected = normalizeCommissionPricingMode(value);
  const samplePrice = samplePriceForCurrency(currency);

  const addedSample = useMemo(
    () =>
      computePriceEntryBreakdown(
        samplePrice,
        commissionPercent,
        currency,
        'added_to_price'
      ),
    [samplePrice, commissionPercent, currency]
  );

  const includedSample = useMemo(
    () =>
      computePriceEntryBreakdown(
        samplePrice,
        commissionPercent,
        currency,
        'included_in_price'
      ),
    [samplePrice, commissionPercent, currency]
  );

  const fmt = (n: number) => earnMoney(n, currency, i18n.language);

  const typeLabel = isRestaurant
    ? t('locationSetup.commission.typeRestaurant', 'Restaurant')
    : t('locationSetup.commission.typeRetail', 'Retail / other');

  const rateSummary = countryName
    ? t(
        'locationSetup.commission.ratePillWithCountry',
        '{{type}} · {{rate}}% commission · {{country}}',
        { type: typeLabel, rate: commissionPercent, country: countryName }
      )
    : t(
        'locationSetup.commission.ratePill',
        '{{type}} · {{rate}}% commission',
        { type: typeLabel, rate: commissionPercent }
      );

  const renderBreakdown = (
    sample: ReturnType<typeof computePriceEntryBreakdown>,
    isIncluded: boolean
  ) => {
    if (!sample) return null;
    return (
      <View
        style={[
          styles.breakdownBox,
          {
            backgroundColor: colors.background.default,
            borderRadius: borderRadius.md,
          },
        ]}
      >
        <View style={styles.breakdownRow}>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t('locationSetup.commission.commissionRow', 'Rendasua commission ({{rate}}%)', {
              rate: commissionPercent,
            })}
          </Text>
          <Text variant="bodySmall" style={[styles.bold, { color: colors.text.primary }]}>
            {isIncluded ? '− ' : '+ '}
            {fmt(sample.commissionAmount)}
          </Text>
        </View>
        <View style={styles.breakdownRow}>
          <Text
            variant="bodySmall"
            style={[
              !isIncluded ? styles.bold : undefined,
              { color: !isIncluded ? colors.text.primary : colors.text.secondary },
            ]}
          >
            {t('locationSetup.commission.buyerSees', 'Price buyers see')}
          </Text>
          <Text
            variant="bodySmall"
            style={[
              styles.bold,
              { color: !isIncluded ? colors.primary.main : colors.text.primary },
            ]}
          >
            {fmt(sample.buyerPrice)}
          </Text>
        </View>
        <View style={styles.breakdownRow}>
          <Text
            variant="bodySmall"
            style={[
              isIncluded ? styles.bold : undefined,
              { color: isIncluded ? colors.text.primary : colors.text.secondary },
            ]}
          >
            {t('locationSetup.commission.youReceive', 'You receive')}
          </Text>
          <Text
            variant="bodySmall"
            style={[
              styles.bold,
              { color: isIncluded ? colors.primary.main : colors.text.primary },
            ]}
          >
            {fmt(sample.merchantNet)}
          </Text>
        </View>
      </View>
    );
  };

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
            <Text variant="labelMedium" style={[styles.bold, { color: colors.primary.main }]}>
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
            <Text variant="labelMedium" style={[styles.bold, { color: colors.primary.main }]}>
              {t('common.change', 'Change')}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <Text
        variant="labelMedium"
        style={[styles.exampleTitle, { color: colors.text.primary, marginTop: spacing.sm }]}
      >
        {t('locationSetup.commission.exampleHeader', 'Example: you enter a price of {{amount}}', {
          amount: fmt(samplePrice),
        })}
      </Text>

      <Pressable
        onPress={() => onChange('added_to_price')}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected === 'added_to_price', disabled }}
        testID="setup-commission-added"
        style={[
          styles.optionCard,
          {
            borderRadius: borderRadius.lg,
            backgroundColor:
              selected === 'added_to_price' ? colors.primarySubtle : colors.background.paper,
            borderColor:
              selected === 'added_to_price' ? colors.primary.main : colors.divider,
            borderWidth: selected === 'added_to_price' ? 2 : 1,
            padding: spacing.md,
            marginTop: spacing.sm,
          },
        ]}
      >
        <View style={styles.optionHeader}>
          <View style={styles.titleBadgeRow}>
            <Text variant="titleSmall" style={[styles.bold, { color: colors.text.primary }]}>
              {t('locationSetup.commission.addedTitle', 'Added to buyer price')}
            </Text>
            <View style={[styles.badge, { backgroundColor: colors.primarySubtle }]}>
              <Text variant="labelSmall" style={[styles.bold, { color: colors.primary.main }]}>
                {t('locationSetup.commission.recommended', 'Recommended')}
              </Text>
            </View>
          </View>
          <View pointerEvents="none">
            <RadioButton.Android
              value="added_to_price"
              status={selected === 'added_to_price' ? 'checked' : 'unchecked'}
              color={colors.primary.main}
            />
          </View>
        </View>
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
          {t(
            'locationSetup.commission.addedSubtitle',
            'We add our commission on top of your price.'
          )}
        </Text>
        {renderBreakdown(addedSample, false)}
      </Pressable>

      <Pressable
        onPress={() => onChange('included_in_price')}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected === 'included_in_price', disabled }}
        testID="setup-commission-included"
        style={[
          styles.optionCard,
          {
            borderRadius: borderRadius.lg,
            backgroundColor:
              selected === 'included_in_price' ? colors.primarySubtle : colors.background.paper,
            borderColor:
              selected === 'included_in_price' ? colors.primary.main : colors.divider,
            borderWidth: selected === 'included_in_price' ? 2 : 1,
            padding: spacing.md,
            marginTop: spacing.sm,
          },
        ]}
      >
        <View style={styles.optionHeader}>
          <Text
            variant="titleSmall"
            style={[styles.bold, styles.flex, { color: colors.text.primary }]}
          >
            {t('locationSetup.commission.includedTitle', 'Included in your price')}
          </Text>
          <View pointerEvents="none">
            <RadioButton.Android
              value="included_in_price"
              status={selected === 'included_in_price' ? 'checked' : 'unchecked'}
              color={colors.primary.main}
            />
          </View>
        </View>
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
          {t(
            'locationSetup.commission.includedSubtitle',
            'Buyers pay your price. We deduct our commission from it.'
          )}
        </Text>
        {renderBreakdown(includedSample, true)}
      </Pressable>

      <Text
        variant="bodySmall"
        style={[styles.footnote, { color: colors.text.secondary, marginTop: spacing.sm }]}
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
  exampleTitle: { fontFamily: fontFamily.semibold },
  optionCard: { width: '100%' },
  optionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  breakdownBox: {
    marginTop: 10,
    padding: 10,
    gap: 6,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footnote: { lineHeight: 18 },
});
