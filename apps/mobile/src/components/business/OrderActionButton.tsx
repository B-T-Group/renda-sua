import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { readyButtonColors } from '../../utils/readyAction';

export type OrderActionTone = 'primary' | 'ready' | 'outline' | 'danger';

export interface OrderActionButtonProps {
  label: string;
  onPress: () => void;
  testID?: string;
  /** primary = blue (Accept, Confirm), ready = gold (Mark ready), outline / danger = secondary. */
  tone?: OrderActionTone;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Slim (40 px) action button for dense order rows. Cards keep their own taller buttons. */
export function OrderActionButton({
  label,
  onPress,
  testID,
  tone = 'primary',
  loading = false,
  disabled = false,
  style,
}: OrderActionButtonProps) {
  const { colors, borderRadius } = useTheme();
  const ready = readyButtonColors(colors);
  const palette = {
    primary: { bg: colors.primary.main, fg: colors.primary.contrast, border: colors.primary.main },
    ready: { bg: ready.background, fg: ready.text, border: ready.border },
    outline: { bg: 'transparent', fg: colors.text.primary, border: colors.divider },
    danger: { bg: 'transparent', fg: colors.error.main, border: colors.error.main },
  }[tone];
  const off = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy: loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: borderRadius.button,
          opacity: off ? 0.6 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : (
        <Text
          style={{ color: palette.fg, fontWeight: '700', fontSize: 13, textAlign: 'center' }}
          numberOfLines={2}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 40,
    minWidth: 96,
    maxWidth: '100%',
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
