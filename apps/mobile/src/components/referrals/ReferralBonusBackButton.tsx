import React from 'react';
import { Pressable } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';

/** Header back control of the referral bonus screen, shown even with no history. */
export function ReferralBonusBackButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable
      testID="bonus-back"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={String(t('common.back', 'Back'))}
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      style={{ marginLeft: 8, paddingVertical: 4, justifyContent: 'center' }}
    >
      <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text.primary} />
    </Pressable>
  );
}
