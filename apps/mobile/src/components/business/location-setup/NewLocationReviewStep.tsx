import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import { earnMoney } from '../../../utils/agentHomeMode';
import {
  computePriceEntryBreakdown,
  type CommissionPricingMode,
} from '../../../utils/buyerPrice';
import {
  formatOperatingHoursSummary,
  type OperatingHours,
} from '../../../utils/operatingHours';
import {
  samplePriceForCurrency,
  type WorkingHoursSelectionMode,
} from '../../../utils/locationSetupHelpers';

export type NewLocationReviewEditTarget =
  | 'details'
  | 'restaurant'
  | 'commissionModel'
  | 'workingHours';

export interface NewLocationReviewStepProps {
  locationName: string;
  addressSummary: string;
  isRestaurant: boolean;
  commissionPercent: number;
  commissionPricingMode: CommissionPricingMode;
  currency: string;
  workingHoursMode: WorkingHoursSelectionMode;
  resolvedHours: OperatingHours | undefined;
  primaryLocationName?: string | null;
  onEditStep: (target: NewLocationReviewEditTarget) => void;
  disabled?: boolean;
}

export function NewLocationReviewStep({
  locationName,
  addressSummary,
  isRestaurant,
  commissionPercent,
  commissionPricingMode,
  currency,
  workingHoursMode,
  resolvedHours,
  primaryLocationName,
  onEditStep,
  disabled = false,
}: NewLocationReviewStepProps) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius, spacing } = useTheme();

  const samplePrice = samplePriceForCurrency(currency);
  const sample = useMemo(
    () =>
      computePriceEntryBreakdown(
        samplePrice,
        commissionPercent,
        currency,
        commissionPricingMode
      ),
    [samplePrice, commissionPercent, currency, commissionPricingMode]
  );

  const fmt = (n: number) => earnMoney(n, currency, i18n.language);

  const hoursText = useMemo(() => {
    if (workingHoursMode === 'skip' || !resolvedHours) {
      return t(
        'locationSetup.review.hoursSetLater',
        'Set later (Mon–Fri 08:00–20:00 default)'
      );
    }
    return formatOperatingHoursSummary(resolvedHours, (k, d) => t(k, d));
  }, [workingHoursMode, resolvedHours, t]);

  const rows: Array<{
    target: NewLocationReviewEditTarget;
    icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
    label: string;
    title: string;
    subtitle: string;
  }> = [
    {
      target: 'details',
      icon: 'map-marker-outline',
      label: t('locationSetup.review.locationLabel', 'Location'),
      title: locationName,
      subtitle: addressSummary,
    },
    {
      target: 'restaurant',
      icon: 'silverware-fork-knife',
      label: t('locationSetup.review.restaurantLabel', 'Restaurant'),
      title: isRestaurant
        ? t('locationSetup.restaurant.yesTitle', 'Yes, we serve prepared meals / food')
        : t('locationSetup.restaurant.noTitle', 'No, retail / products / other'),
      subtitle: isRestaurant
        ? t('locationSetup.review.restaurantRateSummary', '{{rate}}% restaurant commission', {
            rate: commissionPercent,
          })
        : t('locationSetup.review.retailRateSummary', '{{rate}}% retail commission', {
            rate: commissionPercent,
          }),
    },
    {
      target: 'commissionModel',
      icon: 'tag-outline',
      label: t('locationSetup.review.commissionLabel', 'Commission model'),
      title:
        commissionPricingMode === 'included_in_price'
          ? t('locationSetup.commission.includedTitle', 'Included in your price')
          : t('locationSetup.commission.addedTitle', 'Added to buyer price'),
      subtitle: sample
        ? t(
            'locationSetup.review.commissionExample',
            'You enter {{entered}} → buyers see {{buyer}} → you receive {{net}}',
            {
              entered: fmt(samplePrice),
              buyer: fmt(sample.buyerPrice),
              net: fmt(sample.merchantNet),
            }
          )
        : '',
    },
    {
      target: 'workingHours',
      icon: 'clock-outline',
      label: t('locationSetup.review.hoursLabel', 'Working hours'),
      title: hoursText,
      subtitle:
        workingHoursMode === 'skip'
          ? t(
              'locationSetup.review.hoursSkipNote',
              'You can confirm or update hours anytime in Location settings.'
            )
          : t('locationSetup.review.hoursConfirmedNote', 'Confirmed local hours'),
    },
  ];

  return (
    <View style={styles.root}>
      {primaryLocationName ? (
        <View
          style={[
            styles.prefillBanner,
            {
              backgroundColor: colors.primarySubtle,
              borderRadius: borderRadius.md,
              marginBottom: spacing.sm,
            },
          ]}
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
              {primaryLocationName}
            </Text>
          </View>
        </View>
      ) : null}

      <View
        style={[
          styles.summaryCard,
          {
            backgroundColor: colors.background.paper,
            borderColor: colors.divider,
            borderRadius: borderRadius.lg,
          },
        ]}
      >
        {rows.map((row, idx) => (
          <View
            key={row.target}
            style={[
              styles.row,
              idx > 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: colors.divider,
              },
            ]}
          >
            <MaterialCommunityIcons
              name={row.icon}
              size={20}
              color={colors.text.secondary}
              style={styles.rowIcon}
            />
            <View style={styles.flex}>
              <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
                {row.label}
              </Text>
              <Text
                variant="titleSmall"
                style={[styles.bold, { color: colors.text.primary, marginTop: 2 }]}
              >
                {row.title}
              </Text>
              {row.subtitle ? (
                <Text
                  variant="bodySmall"
                  style={{ color: colors.text.secondary, marginTop: 2 }}
                >
                  {row.subtitle}
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={() => onEditStep(row.target)}
              disabled={disabled}
              accessibilityRole="button"
              testID={`review-edit-${row.target}`}
              hitSlop={8}
            >
              <Text variant="labelMedium" style={[styles.bold, { color: colors.primary.main }]}>
                {t('common.edit', 'Edit')}
              </Text>
            </Pressable>
          </View>
        ))}
      </View>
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
  summaryCard: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
  },
  rowIcon: { marginTop: 2 },
});
