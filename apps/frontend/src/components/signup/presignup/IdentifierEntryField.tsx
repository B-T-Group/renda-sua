import React from 'react';
import {
  Box,
  ButtonBase,
  InputAdornment,
  TextField,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { isoToFlagEmoji } from '../../../types/market';
import {
  identifierCountry,
  identifierDialCode,
  identifierError,
  type IdentifierEntry,
  type IdentifierMethod,
} from '../../../utils/identifierEntry';

export function IdentifierEntryField({
  entry,
  disabled,
  onChange,
}: {
  entry: IdentifierEntry;
  disabled?: boolean;
  onChange: () => void;
}) {
  const { i18n } = useTranslation();
  const fr = !!i18n?.language?.toLowerCase().startsWith('fr');
  const isPhone = entry.method === 'phone';
  const country = identifierCountry(entry.country);
  const dial = identifierDialCode(country);
  const error = entry.showError
    ? identifierError(entry.method, entry.value, country, fr)
    : null;
  const label = isPhone
    ? fr
      ? 'Numéro de téléphone'
      : 'Phone number'
    : fr
    ? 'Adresse e-mail'
    : 'Email address';
  const id = React.useId();
  const methods: { value: IdentifierMethod; label: string }[] = [
    { value: 'email', label: 'Email' },
    { value: 'phone', label: fr ? 'Téléphone' : 'Phone' },
  ];

  return (
    <Box>
      <Box
        role="radiogroup"
        aria-label={fr ? 'Recevoir le code par' : 'Receive the code by'}
        sx={{
          display: 'flex',
          gap: 0.5,
          p: 0.5,
          mb: 2.5,
          borderRadius: '12px',
          bgcolor: 'action.hover',
        }}
      >
        {methods.map((m) => {
          const selected = entry.method === m.value;
          return (
            <ButtonBase
              key={m.value}
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              data-testid={'presignup-method-' + m.value}
              onClick={() => {
                if (!selected) {
                  entry.choose(m.value);
                  onChange();
                }
              }}
              sx={{
                flex: 1,
                minHeight: 44,
                borderRadius: '8px',
                fontWeight: 600,
                fontSize: 15,
                bgcolor: selected ? '#0A4FB5' : 'transparent',
                color: selected ? '#FFFFFF' : 'text.primary',
                '&.Mui-focusVisible': {
                  outline: '2px solid #0A4FB5',
                  outlineOffset: 2,
                },
              }}
            >
              {m.label}
            </ButtonBase>
          );
        })}
      </Box>
      <Typography
        component="label"
        htmlFor={id}
        sx={{ display: 'block', mb: 1, fontSize: 14, fontWeight: 600 }}
      >
        {label}
      </Typography>
      <TextField
        key={entry.method}
        id={id}
        fullWidth
        autoFocus
        disabled={disabled}
        type={isPhone ? 'tel' : 'email'}
        name={isPhone ? 'tel-national' : 'email'}
        autoComplete={isPhone ? 'tel-national' : 'email'}
        value={entry.displayValue}
        onChange={(e) => {
          entry.change(e.target.value);
          onChange();
        }}
        onBlur={entry.blur}
        error={!!error}
        helperText={error || undefined}
        placeholder={
          isPhone
            ? country === 'CM'
              ? '6 98 70 00 00'
              : fr
              ? 'Numéro de téléphone'
              : 'Phone number'
            : fr
            ? 'vous@exemple.com'
            : 'you@example.com'
        }
        inputProps={{
          'data-testid': 'presignup-manual-identifier',
          inputMode: isPhone ? 'numeric' : 'email',
          autoCapitalize: 'none',
          autoCorrect: 'off',
          spellCheck: false,
          'aria-label': isPhone
            ? fr
              ? 'Numéro de téléphone, indicatif +' + dial
              : 'Phone number, country code +' + dial
            : label,
        }}
        InputProps={{
          startAdornment: isPhone ? (
            <InputAdornment
              position="start"
              data-testid="presignup-phone-prefix"
            >
              <Box
                component="span"
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.75,
                  pr: 1.25,
                  borderRight: '1px solid',
                  borderColor: 'divider',
                  whiteSpace: 'nowrap',
                  color: 'text.primary',
                  fontWeight: 600,
                }}
              >
                <Box component="span" aria-hidden="true" sx={{ fontSize: 20 }}>
                  {isoToFlagEmoji(country)}
                </Box>
                +{dial}
              </Box>
            </InputAdornment>
          ) : undefined,
        }}
        sx={{
          '& .MuiOutlinedInput-root': {
            bgcolor: 'background.paper',
            borderRadius: '12px',
          },
          '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline':
            {
              borderColor: error ? undefined : '#0A4FB5',
            },
        }}
      />
    </Box>
  );
}
