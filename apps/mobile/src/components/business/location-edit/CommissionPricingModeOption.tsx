import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import { ConfirmActionDialog } from '../../dialogs/ConfirmActionDialog';
import {
  normalizeCommissionPricingMode,
  type CommissionPricingMode,
} from '../../../utils/buyerPrice';
import {
  commissionExampleCurrency,
  formatCommissionRate,
} from '../../../utils/commissionExample';
import {
  CommissionExample,
  CommissionModeChoices,
  useCommissionLocationPricing,
} from '../CommissionModeChoices';

export interface CommissionPricingModeOptionProps {
  mode: CommissionPricingMode;
  canEdit: boolean;
  saving: boolean;
  currency?: string | null;
  country?: string | null;
  isRestaurant?: boolean | null;
  commissionRateOverride?: number | null;
  onSave: (next: CommissionPricingMode) => Promise<void> | void;
}

export function CommissionPricingModeOption({
  mode,
  canEdit,
  saving,
  currency,
  country,
  isRestaurant,
  commissionRateOverride,
  onSave,
}: CommissionPricingModeOptionProps) {
  const { t, i18n } = useTranslation();
  const { colors, shadows, swiftRadius, spacing } = useTheme();
  const fr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const { rate, currency: cur } = useCommissionLocationPricing({
    country,
    isRestaurant,
    currency: commissionExampleCurrency(country, country ? null : currency),
    ...(commissionRateOverride != null
      ? { commissionPercent: commissionRateOverride }
      : {}),
  });
  const current = normalizeCommissionPricingMode(mode);
  const [selected, setSelected] = useState<CommissionPricingMode>(current);
  const [confirmMode, setConfirmMode] = useState<CommissionPricingMode | null>(null);

  React.useEffect(() => {
    setSelected(current);
  }, [current]);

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

  const cardStyle = [
    styles.card,
    shadows.sm,
    swiftRadius.card,
    {
      backgroundColor: colors.surface,
      borderColor: colors.divider,
      padding: spacing.lg,
    },
  ];

  if (!canEdit) {
    const label =
      current === 'included_in_price'
        ? fr
          ? 'Commission incluse'
          : 'Commission included'
        : fr
        ? 'Prix net + commission'
        : 'Net price + commission';
    return (
      <View style={cardStyle} testID="commission-pricing-mode-readonly">
        <Text style={[styles.heading, { color: colors.text.primary }]}>
          {t('business.locations.commissionMode.title', 'Commission pricing model')}
        </Text>
        <View
          style={[
            styles.readonlyBadge,
            { backgroundColor: colors.primarySubtle },
          ]}
        >
          <Text
            variant="labelMedium"
            style={{ color: colors.primary.main, fontWeight: '700' }}
          >
            {label}
          </Text>
        </View>
        <CommissionExample mode={current} rate={rate} currency={cur} />
        <Text
          variant="bodySmall"
          style={{ color: colors.text.secondary, marginTop: spacing.xs }}
        >
          {t(
            'business.locations.payAfter.ownerOnly',
            'Only the business owner can change this.'
          )}
        </Text>
      </View>
    );
  }

  return (
    <View style={cardStyle} testID="commission-pricing-mode-card">
      <Text style={[styles.heading, { color: colors.text.primary }]}>
        {t('business.locations.commissionMode.title', 'Commission pricing model')}
      </Text>
      {rate != null ? (
        <Text
          variant="bodySmall"
          style={[styles.subtitle, { color: colors.text.secondary }]}
        >
          {t(
            'business.locations.commissionMode.subtitle',
            'Choose how Rendasua’s {{rate}}% commission applies to your items.',
            { rate: formatCommissionRate(rate, i18n?.language) }
          )}
        </Text>
      ) : null}
      <View style={{ marginTop: spacing.md }}>
        <CommissionModeChoices
          value={selected}
          onChange={setSelected}
          country={country}
          currency={cur}
          isRestaurant={isRestaurant}
          commissionPercent={rate}
          disabled={saving}
          includedBadge={t(
            'business.locations.commissionMode.defaultBadge',
            'Default'
          )}
          testIDs={{
            added_to_price: 'commission-mode-added',
            included_in_price: 'commission-mode-included',
          }}
        />
      </View>
      <Text
        variant="bodySmall"
        style={[
          styles.footnote,
          { color: colors.text.secondary, marginTop: spacing.md },
        ]}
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
  readonlyBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 8,
    borderRadius: 8,
  },
  footnote: { textAlign: 'center' },
});
