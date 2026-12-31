import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../contexts/ThemeContext';
import type { BusinessFocus } from '../../../types/businessFocus';
import { BusinessChoiceCard } from './BusinessChoiceCard';

const OPTIONS: Array<{ id: BusinessFocus; icon: string; key: string }> = [
  { id: 'sell_items', icon: 'storefront-outline', key: 'sell' },
  { id: 'rent_items', icon: 'calendar-clock-outline', key: 'rent' },
  { id: 'both', icon: 'swap-horizontal', key: 'both' },
];

type Props = {
  /** Pre-selected for existing businesses (Both when they have items and rentals). */
  initial: BusinessFocus | null;
  saving: boolean;
  error: string | null;
  onContinue: (focus: BusinessFocus) => void;
};

/** "What does your business do?" — asked once, before the first tailored Home. */
export function BusinessFocusChoice({ initial, saving, error, onContinue }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  // Follows the pre-selection (it can change once the catalog counts load) until the user taps.
  const [touched, setTouched] = useState<BusinessFocus | null>(null);
  const picked = touched ?? initial;

  return (
    <View
      style={[styles.flex, { backgroundColor: colors.pageBackground, paddingTop: insets.top }]}
      testID="business-focus-choice"
    >
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.xl, gap: spacing.sm }}>
        <Text variant="headlineSmall" style={[styles.title, { color: colors.text.primary }]}>
          {t('business.focus.choice.title', 'What does your business do?')}
        </Text>
        <Text variant="bodyLarge" style={{ color: colors.text.secondary, marginBottom: spacing.sm }}>
          {t('business.focus.choice.subtitle', 'Pick what fits today. You can change it anytime.')}
        </Text>
        {OPTIONS.map((opt) => {
          const selected = picked === opt.id;
          return (
            <BusinessChoiceCard
              key={opt.id}
              icon={opt.icon}
              title={t(`business.focus.choice.${opt.key}Title`)}
              description={t(`business.focus.choice.${opt.key}Body`)}
              selected={selected}
              disabled={saving}
              onPress={() => setTouched(opt.id)}
              testID={`business-focus-choice-${opt.id}`}
            />
          );
        })}
      </ScrollView>
      <View style={{ padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: insets.bottom + spacing.md, gap: spacing.sm }}>
        {error ? (
          <Text variant="bodySmall" style={{ color: colors.error.main, textAlign: 'center' }}>
            {error}
          </Text>
        ) : null}
        <Button
          mode="contained"
          testID="business-focus-choice-continue"
          disabled={!picked || saving}
          loading={saving}
          onPress={() => picked && onContinue(picked)}
          contentStyle={{ height: 48 }}
          style={{ borderRadius: borderRadius.button }}
          labelStyle={{ fontWeight: '700', fontSize: 16 }}
        >
          {t('business.focus.choice.continue', 'Continue')}
        </Button>
        <Text variant="bodySmall" style={{ color: colors.text.secondary, textAlign: 'center' }}>
          {t('business.focus.choice.footer', 'You can switch later from Home.')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  title: { fontWeight: '700' },
});
