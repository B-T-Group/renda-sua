import { Pressable, StyleSheet, View } from 'react-native';
import { RadioButton, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { useMarketBusinessPricing } from '../../hooks/useMarketBusinessPricing';
import { getCachedMarketplaceBusinessPricing } from '../../services/marketplacePricingApi';
import type { CommissionPricingMode } from '../../utils/buyerPrice';
import {
  commissionCountryCode,
  commissionExampleCurrency,
  commissionExampleRate,
  commissionExampleText,
} from '../../utils/commissionExample';

export interface CommissionLocationProps {
  country?: string | null;
  isRestaurant?: boolean | null;
  currency?: string | null;
  commissionPercent?: number | null;
}

export function useCommissionLocationPricing({
  country,
  isRestaurant,
  currency,
  commissionPercent,
}: CommissionLocationProps) {
  const code = commissionCountryCode(country);
  const enabled = commissionPercent === undefined;
  const pricing = useMarketBusinessPricing(code, enabled);
  const rates = getCachedMarketplaceBusinessPricing(code) ?? pricing;
  const rate = enabled
    ? pricing.loading ||
      (rates.countryCode && code && rates.countryCode !== code)
      ? null
      : commissionExampleRate(rates, isRestaurant)
    : commissionPercent ?? null;
  return { rate, currency: commissionExampleCurrency(code, currency) };
}

export function CommissionExample({
  mode,
  rate,
  currency,
}: {
  mode: CommissionPricingMode;
  rate: number | null;
  currency: string;
}) {
  const { i18n } = useTranslation();
  const { colors } = useTheme();
  const text = commissionExampleText(mode, rate, currency, i18n?.language);
  if (!text) return null;
  return (
    <Text
      variant="bodySmall"
      testID={'commission-example-' + mode}
      style={{ color: colors.text.secondary, marginTop: 6, lineHeight: 19 }}
    >
      {text}
    </Text>
  );
}

interface Props extends CommissionLocationProps {
  value: CommissionPricingMode;
  onChange: (mode: CommissionPricingMode) => void;
  disabled?: boolean;
  testIDs?: Record<CommissionPricingMode, string>;
}

export function CommissionModeChoices(props: Props) {
  const { value, onChange, disabled = false, testIDs } = props;
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const fr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const pricing = useCommissionLocationPricing(props);
  const recommended = t(
    'business.locations.commissionMode.recommended',
    'Recommended'
  );
  const recommendedReason = t(
    'business.locations.commissionMode.includedRecommendedReason',
    'Simple prices for your customers'
  );
  const options: Array<{ mode: CommissionPricingMode; label: string }> = [
    {
      mode: 'added_to_price',
      label: fr ? 'Prix net + commission' : 'Net price + commission',
    },
    {
      mode: 'included_in_price',
      label: fr ? 'Commission incluse' : 'Commission included',
    },
  ];
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t(
        'business.locations.commissionMode.title',
        'Commission pricing model'
      )}
      style={styles.list}
    >
      {options.map(({ mode, label }) => {
        const selected = value === mode;
        return (
          <Pressable
            key={mode}
            testID={testIDs?.[mode] ?? 'commission-choice-' + mode}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(mode)}
            style={[
              styles.option,
              {
                borderColor: selected ? colors.primary.main : colors.divider,
                borderWidth: selected ? 2 : 1,
                backgroundColor: colors.surface,
              },
            ]}
          >
            <View style={styles.header}>
              <View pointerEvents="none">
                <RadioButton.Android
                  value={mode}
                  status={selected ? 'checked' : 'unchecked'}
                  color={colors.primary.main}
                />
              </View>
              <View style={styles.labelGroup}>
                <Text style={[styles.label, { color: colors.text.primary }]}>
                  {label}
                </Text>
                {mode === 'included_in_price' ? (
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: colors.primarySubtle },
                    ]}
                  >
                    <Text
                      variant="labelSmall"
                      style={{ color: colors.primary.main }}
                    >
                      {recommended}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
            {mode === 'included_in_price' ? (
              <Text
                variant="bodySmall"
                testID="commission-included-recommended-reason"
                style={{
                  color: colors.text.secondary,
                  marginTop: 6,
                  lineHeight: 19,
                }}
              >
                {recommendedReason}
              </Text>
            ) : null}
            <CommissionExample
              mode={mode}
              rate={pricing.rate}
              currency={pricing.currency}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8, marginTop: 4 },
  option: { borderRadius: 10, padding: 12 },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  labelGroup: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  label: { flexShrink: 1, fontWeight: '700' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
});
