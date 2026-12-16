import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';

export type OtpInputProps = {
  length: number;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Red outline on every box (e.g. wrong code). */
  hasError?: boolean;
  /** Focus the first empty box on mount (opens the keyboard). */
  autoFocus?: boolean;
};

export type OtpInputHandle = {
  /** Focus the first empty box (or the first box when all are empty). */
  focus: () => void;
};

/**
 * Saisie OTP en cases (chiffres), focus auto, retour arrière vers la case précédente.
 * Coller un code complet dans une case remplit tout le champ.
 */
export const OtpInput = forwardRef<OtpInputHandle, OtpInputProps>(function OtpInput(
  { length, value, onChange, disabled, hasError, autoFocus },
  ref
) {
  const { t } = useTranslation();
  const { colors, typography, borderRadius } = useTheme();
  const refs = useRef<(TextInput | null)[]>([]);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

  const digitsOnly = value.replace(/\D/g, '').slice(0, length);
  const digitsRef = useRef(digitsOnly);
  digitsRef.current = digitsOnly;

  const focusFirstEmpty = useCallback(() => {
    const at = Math.min(digitsRef.current.length, length - 1);
    refs.current[at]?.focus();
  }, [length]);

  useImperativeHandle(ref, () => ({ focus: focusFirstEmpty }), [focusFirstEmpty]);

  useEffect(() => {
    if (!autoFocus || disabled) return;
    // Wait a frame so the screen transition has mounted the inputs.
    const id = setTimeout(focusFirstEmpty, 50);
    return () => clearTimeout(id);
    // Only on mount / when it becomes enabled again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus, disabled]);

  const applyFullCode = useCallback(
    (raw: string) => {
      const d = raw.replace(/\D/g, '').slice(0, length);
      onChange(d);
      const focusAt = Math.min(d.length, length - 1);
      requestAnimationFrame(() => refs.current[focusAt]?.focus());
    },
    [length, onChange]
  );

  const handleChangeAt = useCallback(
    (index: number, text: string) => {
      if (disabled) return;
      if (text.length > 1) {
        applyFullCode(text);
        return;
      }
      if (text === '') {
        const next = `${digitsOnly.slice(0, index)}${digitsOnly.slice(index + 1)}`;
        onChange(next);
        return;
      }
      const digit = text.replace(/\D/g, '').slice(-1);
      const prefix = digitsOnly.slice(0, index);
      const suffix = digitsOnly.slice(index + 1);
      const next = `${prefix}${digit}${suffix}`.slice(0, length);
      onChange(next);
      if (digit && index < length - 1) {
        refs.current[index + 1]?.focus();
      }
    },
    [applyFullCode, digitsOnly, disabled, length, onChange]
  );

  const handleKeyPress = useCallback(
    (index: number, key: string) => {
      if (key !== 'Backspace') return;
      if (digitsOnly[index]) return;
      if (index > 0) {
        const next = `${digitsOnly.slice(0, index - 1)}${digitsOnly.slice(index)}`.slice(0, length);
        onChange(next);
        refs.current[index - 1]?.focus();
      }
    },
    [digitsOnly, length, onChange]
  );

  return (
    <View style={styles.row} accessibilityRole="none">
      {Array.from({ length }, (_, i) => (
        <TextInput
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          style={[
            styles.cell,
            {
              borderColor: hasError
                ? colors.error.main
                : focusedIndex === i
                  ? colors.primary.main
                  : colors.border,
              backgroundColor: disabled ? colors.surfaceInput : colors.surface,
              borderRadius: borderRadius.md,
              color: colors.text.primary,
            },
            typography.h5,
          ]}
          value={digitsOnly[i] ?? ''}
          onChangeText={(text) => handleChangeAt(i, text)}
          onFocus={() => setFocusedIndex(i)}
          onBlur={() => setFocusedIndex((cur) => (cur === i ? null : cur))}
          onKeyPress={({ nativeEvent }) => handleKeyPress(i, nativeEvent.key)}
          keyboardType="number-pad"
          maxLength={length}
          editable={!disabled}
          selectTextOnFocus
          textContentType="oneTimeCode"
          autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
          accessibilityLabel={t('auth.otp.digitA11y', 'Digit {{index}} of {{count}}', {
            index: i + 1,
            count: length,
          })}
          accessibilityState={{ disabled: !!disabled }}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  cell: {
    // 48px by default; shrinks on narrow screens (320px) instead of overflowing the row.
    flexBasis: 48,
    flexShrink: 1,
    minWidth: 0,
    maxWidth: 48,
    height: 52,
    textAlign: 'center',
    borderWidth: 1.5,
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
});
