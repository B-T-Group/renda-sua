import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';

export interface AlcoholAgeConfirmRowProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

/**
 * Shown at checkout only when the cart has alcohol. The order can't be placed until it is
 * ticked; the server checks it again.
 */
export function AlcoholAgeConfirmRow({ checked, onChange, disabled }: AlcoholAgeConfirmRowProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  return (
    <Pressable
      testID="checkout-alcohol-age-confirm"
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={[
        styles.row,
        {
          borderColor: checked ? colors.primary.main : colors.divider,
          backgroundColor: colors.surface,
          borderRadius: borderRadius.md,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <MaterialCommunityIcons
        name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'}
        size={24}
        color={checked ? colors.primary.main : colors.text.secondary}
      />
      <View style={[styles.copy, { marginLeft: spacing.sm }]}>
        <Text variant="bodyLarge" style={{ color: colors.text.primary }}>
          {t('checkout.alcoholAge.confirm', 'I confirm I’m of legal drinking age')}
        </Text>
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
          {t('checkout.alcoholAge.help', 'Your order includes alcohol.')}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  copy: { flex: 1 },
});
