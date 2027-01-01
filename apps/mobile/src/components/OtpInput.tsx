import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { normalizeOtpChange } from '../utils/otpCodeInput';

export type OtpInputProps = {
  length: number;
  value: string;
  onChange: (value: string) => void;
  /** Called once when the user completes the code. */
  onComplete?: (value: string) => void;
  disabled?: boolean;
  /** Red outline on every box (e.g. wrong code). */
  hasError?: boolean;
  errorMessage?: string | null;
  /** Focus the input on mount (opens the keyboard). */
  autoFocus?: boolean;
  accessibilityLabel?: string;
  testID?: string;
};

export type OtpInputHandle = {
  /** Focus the code input. */
  focus: () => void;
};

/** One native input drives the visible boxes, preserving SMS autofill and paste. */
export const OtpInput = forwardRef<OtpInputHandle, OtpInputProps>(
  function OtpInput(
    {
      length,
      value,
      onChange,
      onComplete,
      disabled,
      hasError,
      errorMessage,
      autoFocus,
      accessibilityLabel,
      testID,
    },
    ref
  ) {
    const { t, i18n } = useTranslation();
    const { colors, borderRadius } = useTheme();
    const inputRef = useRef<TextInput>(null);
    const [focused, setFocused] = useState(false);
    const digits = (value || '').replace(/\D/g, '').slice(0, length);
    const digitsRef = useRef(digits);
    digitsRef.current = digits;
    const isFr = i18n?.language?.toLowerCase().startsWith('fr');
    const invalid = !!hasError || !!errorMessage;
    const activeIndex = Math.min(digits.length, length - 1);

    const focus = useCallback(() => {
      inputRef.current?.focus();
    }, []);

    useImperativeHandle(ref, () => ({ focus }), [focus]);

    useEffect(() => {
      if (!autoFocus || disabled) return;
      // Wait a frame so the screen transition has mounted the input.
      const id = setTimeout(focus, 50);
      return () => clearTimeout(id);
    }, [autoFocus, disabled, focus]);

    const handleChange = (raw: string) => {
      if (disabled) return;
      const previous = digitsRef.current;
      const next = normalizeOtpChange(previous, raw, length);
      digitsRef.current = next;
      if (next === previous && raw === next) return;
      onChange(next);
      if (next.length === length && next !== previous) onComplete?.(next);
    };

    const label =
      accessibilityLabel ??
      t(
        'auth.otp.inputLabel',
        isFr
          ? 'Code de vérification à {{count}} chiffres'
          : 'Verification code, {{count}} digits',
        { count: length }
      );

    const boxes = (
      <View
        style={[
          styles.row,
          {
            gap: length > 4 ? 6 : 10,
            maxWidth: length > 4 ? length * 56 : length * 76,
          },
        ]}
      >
        {Array.from({ length }, (_, i) => {
          const active = focused && !disabled && i === activeIndex;
          return (
            <View
              key={i}
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                styles.cell,
                length > 4 && styles.compactCell,
                {
                  borderColor: invalid
                    ? colors.error.main
                    : active
                    ? '#0A4FB5'
                    : colors.border,
                  backgroundColor: disabled
                    ? colors.surfaceInput
                    : colors.surface,
                  borderRadius: borderRadius.md,
                },
              ]}
            >
              <Text
                maxFontSizeMultiplier={1.3}
                style={[
                  styles.digit,
                  length > 4 && styles.compactDigit,
                  { color: colors.text.primary },
                ]}
              >
                {digits[i] ?? ''}
              </Text>
            </View>
          );
        })}
        <TextInput
          ref={inputRef}
          testID={testID}
          style={[StyleSheet.absoluteFill, styles.input]}
          value={digits}
          onChangeText={handleChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          keyboardType="number-pad"
          editable={!disabled}
          caretHidden
          selectionColor="transparent"
          underlineColorAndroid="transparent"
          autoCorrect={false}
          autoCapitalize="none"
          textContentType="oneTimeCode"
          autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
          accessibilityLabel={label}
          accessibilityHint={errorMessage || undefined}
          accessibilityState={{ disabled: !!disabled }}
        />
      </View>
    );

    if (!errorMessage) return boxes;
    return (
      <View style={{ width: '100%' }}>
        {boxes}
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[styles.error, { color: colors.error.main }]}
        >
          {errorMessage}
        </Text>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  row: {
    position: 'relative',
    flexDirection: 'row',
    direction: 'ltr',
    alignSelf: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  cell: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  compactCell: { height: 54 },
  digit: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  compactDigit: { fontSize: 23, lineHeight: 30 },
  input: {
    color: 'transparent',
    backgroundColor: 'transparent',
    fontSize: 16,
    textAlign: 'center',
    padding: 0,
    margin: 0,
    // Keep the native input available to autofill while hiding its text and caret.
    opacity: Platform.OS === 'web' ? 1 : 0.02,
  },
  error: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
});
