import { StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';

export interface CompleteOrderBannerProps {
  message: string;
  marginBottom?: number;
}

/** Gold "you're up" banner shown above the order while the Complete order bar is live. */
export function CompleteOrderBanner({ message, marginBottom = 12 }: CompleteOrderBannerProps) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLabel={message}
      style={[
        styles.row,
        { backgroundColor: colors.accent.tint, borderColor: colors.accent.main, marginBottom },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: colors.accent.main }]}>
        <MaterialCommunityIcons name="bell" size={16} color={colors.accent.ink} />
      </View>
      <Text style={[styles.text, { color: colors.accent.text, fontFamily: fontFamily.displayBold }]}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  icon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, fontSize: 14, lineHeight: 20 },
});
