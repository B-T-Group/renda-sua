import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../contexts/ThemeContext';
import type { BusinessFocus } from '../../../types/businessFocus';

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
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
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
            <Pressable
              key={opt.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              testID={`business-focus-choice-${opt.id}`}
              disabled={saving}
              onPress={() => setTouched(opt.id)}
              style={[
                styles.option,
                {
                  ...swiftRadius.card,
                  borderColor: selected ? colors.primary.main : colors.divider,
                  borderWidth: selected ? 2 : 1,
                  backgroundColor: selected ? colors.primaryTint : colors.surface,
                  padding: selected ? spacing.md - 1 : spacing.md,
                },
              ]}
            >
              <View style={[styles.icon, { backgroundColor: colors.primaryTint, borderRadius: borderRadius.icon }]}>
                <MaterialCommunityIcons name={opt.icon as never} size={24} color={colors.primary.main} />
              </View>
              <View style={styles.flex}>
                <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
                  {t(`business.focus.choice.${opt.key}Title`)}
                </Text>
                <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginTop: 4 }}>
                  {t(`business.focus.choice.${opt.key}Body`)}
                </Text>
              </View>
              <MaterialCommunityIcons
                name={selected ? 'radiobox-marked' : 'radiobox-blank'}
                size={24}
                color={selected ? colors.primary.main : colors.text.disabled}
              />
            </Pressable>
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
  option: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
