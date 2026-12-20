import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Box, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';

export interface PinCodeFieldsProps {
  value: string;
  onChange: (next: string) => void;
  length?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  autoCompleteOneTimeCode?: boolean;
  /** Red outline on every box (wrong code). */
  error?: boolean;
  /** Change this number to move focus back to the first box. */
  focusFirstToken?: number;
  /** Box height in px (default 56). */
  boxHeight?: number;
  /**
   * Sharp, square corners instead of the rounded text-field corners.
   * Opt-in so the other code/PIN screens keep their current look.
   */
  square?: boolean;
}

function clampDigits(value: string, length: number): string {
  return value.replace(/\D/g, '').slice(0, length);
}

/**
 * Code entry boxes used by the sign-in gate, the `/auth/otp` page and add-phone.
 * Accepts typing, paste anywhere, and OS one-time-code autofill (several digits
 * arriving in one box at once).
 */
export const PinCodeFields: React.FC<PinCodeFieldsProps> = ({
  value,
  onChange,
  length = 4,
  disabled = false,
  autoFocus = false,
  autoCompleteOneTimeCode = false,
  error = false,
  focusFirstToken,
  boxHeight = 56,
  square = false,
}) => {
  const { t } = useTranslation();
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const digits = useMemo(() => {
    const v = clampDigits(value || '', length);
    return Array.from({ length }, (_, i) => v[i] ?? '');
  }, [length, value]);

  const focusAt = useCallback((index: number) => {
    setTimeout(() => inputRefs.current[index]?.focus(), 0);
  }, []);

  useEffect(() => {
    if (focusFirstToken === undefined || focusFirstToken === 0) return;
    focusAt(0);
  }, [focusAt, focusFirstToken]);

  const setDigit = useCallback(
    (index: number, nextRaw: string) => {
      const typed = nextRaw.replace(/\D/g, '');
      // Autofill / paste into one box: several digits arrive at once.
      if (typed.length > 1 && (typed.length > 2 || !digits[index])) {
        const before = digits.slice(0, index).join('');
        const next = clampDigits(before + typed, length);
        onChange(next);
        focusAt(Math.min(next.length, length - 1));
        return;
      }
      const nextDigit = typed.slice(-1);
      const nextDigits = [...digits];
      nextDigits[index] = nextDigit;
      onChange(clampDigits(nextDigits.join(''), length));
      if (nextDigit && index < length - 1) focusAt(index + 1);
    },
    [digits, focusAt, length, onChange]
  );

  const handleKeyDown = useCallback(
    (index: number, e: React.KeyboardEvent) => {
      if (e.key === 'Backspace' && !digits[index] && index > 0) {
        const nextDigits = [...digits];
        nextDigits[index - 1] = '';
        onChange(clampDigits(nextDigits.join(''), length));
        inputRefs.current[index - 1]?.focus();
      }
      if (e.key === 'ArrowLeft' && index > 0) {
        inputRefs.current[index - 1]?.focus();
      }
      if (e.key === 'ArrowRight' && index < length - 1) {
        inputRefs.current[index + 1]?.focus();
      }
    },
    [digits, length, onChange]
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const next = clampDigits(e.clipboardData.getData('text'), length);
      if (!next) return;
      e.preventDefault();
      onChange(next);
      focusAt(Math.min(next.length, length - 1));
    },
    [focusAt, length, onChange]
  );

  return (
    <Box
      sx={{
        display: 'flex',
        gap: square ? { xs: 1.25, sm: 1.5 } : 1,
        justifyContent: 'center',
        mb: square ? 0 : 2,
      }}
      onPaste={handlePaste}
    >
      {Array.from({ length }, (_, i) => (
        <TextField
          key={i}
          inputRef={(el) => {
            inputRefs.current[i] = el;
          }}
          value={digits[i]}
          onChange={(e) => setDigit(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          error={error}
          inputProps={{
            // Not 1: the OS one-time-code autofill drops the whole code into box 1.
            maxLength: i === 0 ? length : 2,
            inputMode: 'numeric',
            pattern: '[0-9]*',
            autoComplete: autoCompleteOneTimeCode && i === 0 ? 'one-time-code' : 'off',
            'aria-label': `${t('auth.otp.digitLabel', 'Digit {{n}}', { n: i + 1 })}`,
            'aria-invalid': error || undefined,
          }}
          sx={{
            width: square ? { xs: 56, sm: 64 } : 56,
            '& .MuiOutlinedInput-root': {
              height: boxHeight,
              // sx borderRadius is multiplied by theme.shape (12px), so 2 = 24px pills.
              borderRadius: square ? 0 : 2,
              ...(square && {
                bgcolor: digits[i] ? 'action.hover' : 'background.paper',
                transition: 'background-color 0.15s ease',
                // !important beats the OutlinedInput root's own 12px radius.
                borderRadius: '0px !important',
                '& .MuiOutlinedInput-notchedOutline': {
                  borderRadius: '0px !important',
                  ...(digits[i] && !error && { borderColor: 'text.secondary' }),
                },
                '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                  borderWidth: '2px',
                },
              }),
            },
            '& .MuiInputBase-input': {
              textAlign: 'center',
              fontSize: square ? '1.5rem' : '1.25rem',
              fontWeight: 700,
              ...(square && {
                p: 0,
                height: '100%',
                fontVariantNumeric: 'tabular-nums',
                caretColor: 'primary.main',
              }),
            },
          }}
        />
      ))}
    </Box>
  );
};
