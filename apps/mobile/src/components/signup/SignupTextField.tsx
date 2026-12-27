import React, { forwardRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';

export interface SignupTextFieldProps
  extends Omit<TextInputProps, 'style' | 'editable'> {
  label: string;
  /** Optional hint shown on the right of the label (e.g. "(optional)"). */
  labelHint?: string;
  hasError?: boolean;
  disabled?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  /** Rendered inside the field on the right (e.g. a loading spinner). */
  right?: React.ReactNode;
}

/**
 * Signup text field styled like `PhoneNumberInput`: label above, white surface,
 * 1.5px border, 12px radius, 52px min height and 16px body text.
 */
export const SignupTextField = forwardRef<TextInput, SignupTextFieldProps>(function SignupTextField({
  label,
  labelHint,
  hasError = false,
  disabled = false,
  containerStyle,
  right,
  onFocus,
  onBlur,
  ...inputProps
}, ref) {
  const { colors, typography, borderRadius } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = hasError
    ? colors.error.main
    : focused
      ? colors.primary.main
      : colors.border;

  return (
    <View style={[styles.wrap, containerStyle]}>
      <View style={styles.labelRow}>
        <Text variant="labelLarge" style={{ color: colors.text.secondary }}>
          {label}
        </Text>
        {labelHint ? (
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {labelHint}
          </Text>
        ) : null}
      </View>
      <View
        style={[
          styles.field,
          {
            backgroundColor: colors.surface,
            borderColor,
            borderRadius: borderRadius.md,
            opacity: disabled ? 0.6 : 1,
          },
        ]}
      >
        <TextInput
          ref={ref}
          {...inputProps}
          editable={!disabled}
          placeholderTextColor={colors.text.disabled}
          accessibilityLabel={inputProps.accessibilityLabel ?? label}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, typography.body1, { color: colors.text.primary }]}
        />
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    minHeight: 52,
    overflow: 'hidden',
  },
  input: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 14 : 12,
    minHeight: 48,
  },
  right: { paddingRight: 12 },
});
