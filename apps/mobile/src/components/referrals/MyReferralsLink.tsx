import React from 'react';
import { Pressable, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { Body, Title, styles as base } from './ReferralBonusView';

/** Entry to the bonus history from a screen that already lists referrals. Loads nothing. */
export function MyReferralsLink({ onOpen }: { onOpen: () => void }) {
  const { colors, borderRadius } = useTheme();
  const { t } = useTranslation();
  return (
    <Pressable
      testID="my-referrals-link"
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => [base.card, base.row, { backgroundColor: colors.surface, borderColor: colors.divider, borderRadius: borderRadius.lg, opacity: pressed ? 0.8 : 1 }]}
    >
      <MaterialCommunityIcons name="gift-outline" size={24} color={colors.primary.main} />
      <View style={base.grow}><Title>{String(t('myReferrals.linkTitle'))}</Title><Body>{String(t('myReferrals.linkSubtitle'))}</Body></View>
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.text.secondary} />
    </Pressable>
  );
}
