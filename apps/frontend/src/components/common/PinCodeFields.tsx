import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import {
  normalizeOtpChange,
  normalizePastedOtp,
} from '../../utils/otpCodeInput';

export interface PinCodeFieldsProps {
  value: string;
  onChange: (next: string) => void;
  /** Called once when the user completes the code. */
  onComplete?: (next: string) => void;
  length?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  autoCompleteOneTimeCode?: boolean;
  /** Red outline on every box (wrong code). */
  error?: boolean;
  errorMessage?: string | null;
  /** Change this number to move focus back to the input. */
  focusFirstToken?: number;
  /** Box height in px (default 64). */
  boxHeight?: number;
  /** Preserve the sharp corners previously chosen for /auth/otp. */
  square?: boolean;
  accessibilityLabel?: string;
  testId?: string;
}

/**
 * Code entry boxes driven by one native input, so browser autofill and paste
 * fill the whole code.
 */
export const PinCodeFields: React.FC<PinCodeFieldsProps> = ({
  value,
  onChange,
  onComplete,
  length = 4,
  disabled = false,
  autoFocus = false,
  autoCompleteOneTimeCode = false,
  error = false,
  errorMessage,
  focusFirstToken,
  boxHeight = 64,
  square = false,
  accessibilityLabel,
  testId,
}) => {
  const { t, i18n } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const errorId = React.useId();
  const digits = (value || '').replace(/\D/g, '').slice(0, length);
  const digitsRef = useRef(digits);
  digitsRef.current = digits;
  const invalid = error || !!errorMessage;
  const activeIndex = Math.min(digits.length, length - 1);
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');

  const moveCaretToEnd = useCallback(() => {
    const input = inputRef.current;
    if (!input) return;
    const end = input.value.length;
    try {
      input.setSelectionRange(end, end);
    } catch {
      // Some input types do not support selection ranges.
    }
  }, []);

  useEffect(() => {
    if (focusFirstToken === undefined || focusFirstToken === 0) return;
    const id = setTimeout(() => {
      inputRef.current?.focus();
      moveCaretToEnd();
    }, 0);
    return () => clearTimeout(id);
  }, [focusFirstToken, moveCaretToEnd]);

  const apply = (next: string) => {
    if (disabled) return;
    const previous = digitsRef.current;
    digitsRef.current = next;
    if (next !== previous) {
      onChange(next);
      if (next.length === length) onComplete?.(next);
    }
  };

  const label =
    accessibilityLabel ??
    (autoCompleteOneTimeCode
      ? t(
          'auth.otp.inputLabel',
          isFr
            ? 'Code de vérification à {{count}} chiffres'
            : 'Verification code, {{count}} digits',
          { count: length }
        )
      : t(
          'auth.otp.pinInputLabel',
          isFr ? 'Code PIN à {{count}} chiffres' : 'PIN, {{count}} digits',
          { count: length }
        ));

  return (
    <Box sx={{ width: '100%' }}>
      <Box
        dir="ltr"
        sx={{
          position: 'relative',
          display: 'flex',
          gap: length > 4 ? { xs: 0.75, sm: 1 } : { xs: 1, sm: 1.5 },
          justifyContent: 'center',
          width: '100%',
          maxWidth: length > 4 ? length * 56 : length * 76,
          mx: 'auto',
          mb: square ? 0 : 2,
        }}
      >
        {Array.from({ length }, (_, i) => {
          const active = focused && !disabled && i === activeIndex;
          return (
            <Box
              key={i}
              aria-hidden="true"
              sx={{
                flex: '1 1 0',
                minWidth: 0,
                boxSizing: 'border-box',
                height: {
                  xs: Math.min(boxHeight, length > 4 ? 54 : 60),
                  sm: boxHeight,
                },
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '2px solid',
                borderColor: invalid
                  ? 'error.main'
                  : active
                  ? '#0A4FB5'
                  : 'divider',
                borderRadius: square ? 0 : '12px',
                bgcolor: disabled
                  ? 'action.disabledBackground'
                  : active
                  ? 'rgba(10, 79, 181, 0.04)'
                  : 'background.paper',
                color: 'text.primary',
                fontSize:
                  length > 4
                    ? { xs: '1.4rem', sm: '1.6rem' }
                    : { xs: '1.75rem', sm: '2rem' },
                fontWeight: 700,
                lineHeight: 1,
                fontVariantNumeric: 'tabular-nums',
                transition: 'border-color 0.15s ease',
              }}
            >
              {digits[i] ?? ''}
            </Box>
          );
        })}
        <Box
          component="input"
          ref={inputRef}
          type="text"
          name={autoCompleteOneTimeCode ? 'one-time-code' : 'pin'}
          value={digits}
          disabled={disabled}
          autoFocus={autoFocus}
          autoComplete={autoCompleteOneTimeCode ? 'one-time-code' : 'off'}
          inputMode="numeric"
          pattern="[0-9]*"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-label={label}
          aria-invalid={invalid || undefined}
          aria-describedby={errorMessage ? errorId : undefined}
          data-testid={testId}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            apply(normalizeOtpChange(digitsRef.current, e.target.value, length))
          }
          onPaste={(e: React.ClipboardEvent<HTMLInputElement>) => {
            e.preventDefault();
            apply(
              normalizePastedOtp(
                digitsRef.current,
                e.clipboardData.getData('text'),
                length
              )
            );
          }}
          onFocus={() => {
            setFocused(true);
            moveCaretToEnd();
          }}
          onBlur={() => setFocused(false)}
          onClick={moveCaretToEnd}
          onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              moveCaretToEnd();
            }
          }}
          onSelect={(e: React.SyntheticEvent<HTMLInputElement>) => {
            const input = e.currentTarget;
            // Allow selecting the whole code, otherwise keep editing at the end.
            const whole =
              input.selectionStart === 0 &&
              input.selectionEnd === input.value.length &&
              input.value.length > 0;
            if (!whole) moveCaretToEnd();
          }}
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            boxSizing: 'border-box',
            margin: 0,
            padding: 0,
            border: 0,
            outline: 'none',
            background: 'transparent',
            color: 'transparent',
            WebkitTextFillColor: 'transparent',
            caretColor: 'transparent',
            fontSize: '16px',
            cursor: disabled ? 'default' : 'text',
            opacity: 0.02,
            '&::selection': { background: 'transparent', color: 'transparent' },
          }}
        />
      </Box>
      {errorMessage ? (
        <Typography
          id={errorId}
          role="alert"
          color="error"
          variant="body2"
          sx={{ mt: 1, mb: 2, textAlign: 'center' }}
        >
          {errorMessage}
        </Typography>
      ) : null}
    </Box>
  );
};
