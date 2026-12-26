import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, RadioButton, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import { ConfirmActionDialog } from '../../dialogs/ConfirmActionDialog';
import { useSellerCommissionRate } from '../../../hooks/business/useSellerCommissionRate';
import { earnMoney } from '../../../utils/agentHomeMode';
import {
  computePriceEntryBreakdown,
  currencyMinorFactor,
  normalizeCommissionPricingMode,
  type CommissionPricingMode,
} from '../../../utils/buyerPrice';

export interface CommissionPricingModeOptionProps {
  mode: CommissionPricingMode;
  canEdit: boolean;
  saving: boolean;
  currency?: string | null;
  commissionRateOverride?: number | null;
  onSave: (next: CommissionPricingMode) => Promise<void> | void;
}

const SAMPLE_ZERO_DECIMAL = 10000;
const SAMPLE_DECIMAL = 100;

function sampleBaseAmount(currency: string | null | undefined): number {
  return currencyMinorFactor(currency) === 1 ? SAMPLE_ZERO_DECIMAL : SAMPLE_DECIMAL;
}

export function CommissionPricingModeOption({
  mode,
  canEdit,
  saving,
  currency,
  commissionRateOverride,
  onSave,
}: CommissionPricingModeOptionProps) {
  const { t, i18n } = useTranslation();
  const { colors, shadows, swiftRadius, spacing, borderRadius } = useTheme();
  const hookRate = useSellerCommissionRate();
  const rate = commissionRateOverride ?? hookRate ?? 7;
  const cur = currency || 'XAF';
  const current = normalizeCommissionPricingMode(mode);

  const [selected, setSelected] = useState<CommissionPricingMode>(current);
  const [confirmMode, setConfirmMode] = useState<CommissionPricingMode | null>(null);

  React.useEffect(() => {
    setSelected(current);
  }, [current]);

  const samplePrice = sampleBaseAmount(cur);
  const addedSample = useMemo(
    () => computePriceEntryBreakdown(samplePrice, rate, cur, 'added_to_price'),
    [samplePrice, rate, cur]
  );
  const includedSample = useMemo(
    () => computePriceEntryBreakdown(samplePrice, rate, cur, 'included_in_price'),
    [samplePrice, rate, cur]
  );

  const fmt = (n: number) => earnMoney(n, cur, i18n.language);
  const dirty = selected !== current;

  const handleSavePress = () => {
    if (!canEdit || !dirty || saving) return;
    setConfirmMode(selected);
  };

  const handleConfirmSwitch = async () => {
    if (!confirmMode) return;
    const next = confirmMode;
    setConfirmMode(null);
    await onSave(next);
  };

  const renderBreakdown = (
    sample: ReturnType<typeof computePriceEntryBreakdown>,
    isIncluded: boolean
  ) => {
    if (!sample) return null;
    const sign = isIncluded ? '−' : '+';
    return (
      <View
        style={[
          styles.sampleBox,
          {
            backgroundColor: colors.background.default,
            borderRadius: borderRadius.md,
            padding: spacing.sm,
            marginTop: spacing.sm,
          },
        ]}
      >
        <View style={styles.sampleRow}>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t('business.locations.commissionMode.buyerPriceLabel', 'Price shown to buyers')}
          </Text>
          <Text variant="bodySmall" style={[styles.bold, { color: colors.text.primary }]}>
            {fmt(sample.buyerPrice)}
          </Text>
        </View>
        <View style={styles.sampleRow}>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t('business.locations.commissionMode.commissionLabel', 'Commission ({{rate}}%)', {
              rate,
            })}
          </Text>
          <Text variant="bodySmall" style={[styles.bold, { color: colors.text.primary }]}>
            {sign + fmt(sample.commissionAmount)}
          </Text>
        </View>
        <View style={[styles.sampleRow, styles.sampleTotal, { borderTopColor: colors.divider }]}>
          <Text variant="bodyMedium" style={[styles.bold, { color: colors.text.primary }]}>
            {t('business.locations.commissionMode.youReceiveLabel', 'You receive')}
          </Text>
          <Text variant="titleSmall" style={[styles.bold, { color: colors.success.main }]}>
            {fmt(sample.merchantNet)}
          </Text>
        </View>
      </View>
    );
  };

  if (!canEdit) {
    const label =
      current === 'included_in_price'
        ? t('business.locations.commissionMode.includedTitle', 'Included in your price')
        : t('business.locations.commissionMode.addedTitle', 'Added to buyer price');
    return (
      <View
        style={[
          styles.card,
          shadows.sm,
          swiftRadius.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.divider,
            padding: spacing.lg,
          },
        ]}
        testID="commission-pricing-mode-readonly"
      >
        <Text style={[styles.heading, { color: colors.text.primary }]}>
          {t('business.locations.commissionMode.title', 'Commission pricing model')}
        </Text>
        <View
          style={[
            styles.readonlyBadge,
            { backgroundColor: colors.primarySubtle, borderRadius: borderRadius.sm },
          ]}
        >
          <Text variant="labelMedium" style={{ color: colors.primary.main, fontWeight: '700' }}>
            {label}
          </Text>
        </View>
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: spacing.xs }}>
          {t(
            'business.locations.payAfter.ownerOnly',
            'Only the business owner can change this.'
          )}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        shadows.sm,
        swiftRadius.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          padding: spacing.lg,
        },
      ]}
      testID="commission-pricing-mode-card"
    >
      <Text style={[styles.heading, { color: colors.text.primary }]}>
        {t('business.locations.commissionMode.title', 'Commission pricing model')}
      </Text>
      <Text variant="bodySmall" style={[styles.subtitle, { color: colors.text.secondary }]}>
        {t(
          'business.locations.commissionMode.subtitle',
          'Choose how Rendasua’s {{rate}}% commission applies to your items.',
          { rate }
        )}
      </Text>

      <Pressable
        onPress={() => setSelected('added_to_price')}
        disabled={saving}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected === 'added_to_price', disabled: saving }}
        testID="commission-mode-added"
        style={[
          styles.optionCard,
          {
            borderRadius: borderRadius.md,
            borderColor:
              selected === 'added_to_price' ? colors.primary.main : colors.divider,
            borderWidth: selected === 'added_to_price' ? 2 : 1,
            padding: spacing.md,
            marginTop: spacing.md,
          },
        ]}
      >
        <View style={styles.optionHeader}>
          <View pointerEvents="none">
            <RadioButton.Android
              value="added_to_price"
              status={selected === 'added_to_price' ? 'checked' : 'unchecked'}
              color={colors.primary.main}
            />
          </View>
          <Text variant="titleSmall" style={[styles.bold, styles.flex, { color: colors.text.primary }]}>
            {t('business.locations.commissionMode.addedTitle', 'Added to buyer price')}
          </Text>
          <View style={[styles.defaultBadge, { backgroundColor: colors.primarySubtle }]}>
            <Text variant="labelSmall" style={{ color: colors.primary.main, fontWeight: '700' }}>
              {t('business.locations.commissionMode.defaultBadge', 'Default')}
            </Text>
          </View>
        </View>
        <Text variant="bodySmall" style={[styles.optionDesc, { color: colors.text.secondary }]}>
          {t(
            'business.locations.commissionMode.addedDesc',
            'Buyers pay the commission on top of your price. E.g. you enter {{entered}} → buyer pays {{buyer}}, you receive {{net}}.',
            {
              entered: fmt(samplePrice),
              buyer: fmt(addedSample?.buyerPrice ?? samplePrice),
              net: fmt(addedSample?.merchantNet ?? samplePrice),
            }
          )}
        </Text>
        {renderBreakdown(addedSample, false)}
      </Pressable>

      <Pressable
        onPress={() => setSelected('included_in_price')}
        disabled={saving}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected === 'included_in_price', disabled: saving }}
        testID="commission-mode-included"
        style={[
          styles.optionCard,
          {
            borderRadius: borderRadius.md,
            borderColor:
              selected === 'included_in_price' ? colors.primary.main : colors.divider,
            borderWidth: selected === 'included_in_price' ? 2 : 1,
            padding: spacing.md,
            marginTop: spacing.md,
          },
        ]}
      >
        <View style={styles.optionHeader}>
          <View pointerEvents="none">
            <RadioButton.Android
              value="included_in_price"
              status={selected === 'included_in_price' ? 'checked' : 'unchecked'}
              color={colors.primary.main}
            />
          </View>
          <Text variant="titleSmall" style={[styles.bold, styles.flex, { color: colors.text.primary }]}>
            {t('business.locations.commissionMode.includedTitle', 'Included in your price')}
          </Text>
        </View>
        <Text variant="bodySmall" style={[styles.optionDesc, { color: colors.text.secondary }]}>
          {t(
            'business.locations.commissionMode.includedDesc',
            'Buyers pay your exact listed price. E.g. you enter {{entered}} → buyer pays {{buyer}}, you receive {{net}}.',
            {
              entered: fmt(samplePrice),
              buyer: fmt(includedSample?.buyerPrice ?? samplePrice),
              net: fmt(includedSample?.merchantNet ?? samplePrice),
            }
          )}
        </Text>
        {renderBreakdown(includedSample, true)}
      </Pressable>

      <Text
        variant="bodySmall"
        style={[styles.footnote, { color: colors.text.secondary, marginTop: spacing.md }]}
      >
        {t(
          'business.locations.commissionMode.footnote',
          'Applies to new orders at this location only.'
        )}
      </Text>

      {dirty ? (
        <Button
          mode="contained"
          onPress={handleSavePress}
          loading={saving}
          disabled={saving}
          style={{ marginTop: spacing.sm }}
          testID="commission-mode-save"
        >
          {t('common.save', 'Save')}
        </Button>
      ) : null}

      <ConfirmActionDialog
        visible={confirmMode !== null}
        title={t(
          'business.locations.commissionMode.confirmTitle',
          'Switch commission pricing model?'
        )}
        message={
          confirmMode === 'included_in_price'
            ? t(
                'business.locations.commissionMode.confirmToIncluded',
                'Existing item prices will stay as entered. Buyers will immediately see your entered prices, and Rendasua’s commission will be deducted from your payout on new orders.'
              )
            : t(
                'business.locations.commissionMode.confirmToAdded',
                'Existing item prices will stay as entered. Rendasua’s commission will immediately be added on top for buyers, and you will receive your full entered price on new orders.'
              )
        }
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t(
          'business.locations.commissionMode.confirmButton',
          'Switch model'
        )}
        onDismiss={() => setConfirmMode(null)}
        onConfirm={() => void handleConfirmSwitch()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  heading: { fontFamily: fontFamily.bold, fontSize: 18 },
  subtitle: { marginTop: 4, lineHeight: 20 },
  optionCard: {},
  optionHeader: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  optionDesc: { marginTop: 4, lineHeight: 19 },
  defaultBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  readonlyBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, marginTop: 8 },
  sampleBox: { gap: 4 },
  sampleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  sampleTotal: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, marginTop: 4 },
  footnote: { textAlign: 'center' },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
});
