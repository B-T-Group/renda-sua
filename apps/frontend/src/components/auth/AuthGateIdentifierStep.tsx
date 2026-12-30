import EmailOutlined from '@mui/icons-material/EmailOutlined';
import SmsOutlined from '@mui/icons-material/SmsOutlined';
import { Alert, Box, Button, Link, Stack, TextField, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClientFlags } from '../../hooks/useClientFlags';
import {
  getBrowserDefaultCountryCode,
  getDefaultLoginMethod,
  type LoginIdentifierMode,
} from '../../utils/authDefaults';
import { getAuthOtpCodeLength } from '../../config/authConfig';
import { useLoginPhoneEntry } from '../../hooks/useLoginPhoneEntry';
import CountryPhoneNumberInput from '../common/CountryPhoneNumberInput';
import SocialAuthButtons from './SocialAuthButtons';

export interface AuthGateIdentifierStepProps {
  disabled?: boolean;
  error: string | null;
  onClearError: () => void;
  onValidationError: (message: string) => void;
  onSubmit: (payload: { email?: string; phone_number?: string }) => void;
  onUniversalLoginFallback?: () => void;
  /** Where social sign-in should return the user. */
  returnTo?: string;
}

const AuthGateIdentifierStep: React.FC<AuthGateIdentifierStepProps> = ({
  disabled,
  error,
  onClearError,
  onValidationError,
  onSubmit,
  onUniversalLoginFallback,
  returnTo,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const { flags } = useClientFlags();
  const ulFallbackOn = flags.auth_gate_ul_fallback ?? true;
  const browserCountry = getBrowserDefaultCountryCode();
  const otpLen = getAuthOtpCodeLength();
  const [identifierMode, setIdentifierMode] = useState<LoginIdentifierMode>(() =>
    getDefaultLoginMethod(browserCountry)
  );
  const [emailValue, setEmailValue] = useState('');
  const phone = useLoginPhoneEntry();

  const submit = useCallback(() => {
    onClearError();
    if (identifierMode === 'phone') {
      if (!phone.nationalNumber) {
        onValidationError(t('auth.phoneRequired', 'Please enter your phone number'));
        return;
      }
      if (!phone.e164) {
        phone.setShowError(true);
        return;
      }
      onSubmit({ phone_number: phone.e164 });
      return;
    }
    const trimmed = emailValue.trim().toLowerCase();
    if (!trimmed) {
      onValidationError(t('auth.emailRequired', 'Please enter your email address'));
      return;
    }
    if (!trimmed.includes('@')) {
      onValidationError(t('auth.emailInvalid', 'Please enter a valid email address'));
      return;
    }
    onSubmit({ email: trimmed });
  }, [emailValue, identifierMode, onClearError, onSubmit, onValidationError, phone, t]);

  const PrimaryIcon = identifierMode === 'phone' ? SmsOutlined : EmailOutlined;

  return (
    <Stack spacing={2}>
      <SocialAuthButtons
        surface="login"
        returnTo={returnTo}
        disabled={disabled}
      />
      {error && (
        <Alert severity="error" onClose={onClearError}>
          {error}
        </Alert>
      )}
      <Box
        sx={{
          border: 1,
          borderColor: 'divider',
          borderRadius: 2.5,
          p: 2,
          bgcolor: alpha(theme.palette.primary.main, 0.03),
        }}
      >
        <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ mb: 2 }}>
          <Box
            sx={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              bgcolor: alpha(theme.palette.primary.main, 0.12),
              color: 'primary.main',
            }}
          >
            <PrimaryIcon fontSize="small" />
          </Box>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="subtitle1" fontWeight={700}>
              {identifierMode === 'phone'
                ? t('auth.phoneLoginTitle', 'Continue with phone')
                : t('auth.emailOtpLoginTitle', 'Continue with email code')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {identifierMode === 'phone'
                ? t(
                    'auth.gate.hintPhone',
                    'We’ll text you a {{count}}-digit code.',
                    { count: otpLen }
                  )
                : t(
                    'auth.gate.hintEmail',
                    'We’ll email you a {{count}}-digit code.',
                    { count: otpLen }
                  )}
            </Typography>
          </Box>
        </Stack>
        {identifierMode === 'phone' ? (
          <Box
            component="form"
            noValidate
            onSubmit={(e: React.FormEvent) => {
              e.preventDefault();
              submit();
            }}
          >
            <CountryPhoneNumberInput
              countryCode={phone.countryCode}
              onCountryCodeChange={phone.setCountryCode}
              nationalNumber={phone.nationalNumber}
              onNationalNumberChange={phone.setNationalNumber}
              countryLabel={t('auth.phoneCountry', 'Country')}
              phoneLabel={t('auth.phoneNumber', 'Phone Number')}
              invalidPhoneMessage={t(
                'auth.addPhoneBanner.phoneInvalid',
                'Please enter a valid phone number for the selected country.'
              )}
              isPhoneValid={!phone.showError}
              disabled={disabled}
            />
          </Box>
        ) : (
          <TextField
            fullWidth
            type="email"
            placeholder={t('auth.emailPlaceholder', 'you@example.com')}
            value={emailValue}
            onChange={(e) => setEmailValue(e.target.value)}
            disabled={disabled}
            autoFocus
            inputProps={{ inputMode: 'email' }}
          />
        )}
      </Box>
      <Button variant="contained" size="large" disabled={disabled} onClick={submit}>
        {t('auth.sendCodeButton', 'Send code')}
      </Button>
      <Button
        variant="text"
        disabled={disabled}
        onClick={() => {
          onClearError();
          setIdentifierMode((m) => (m === 'phone' ? 'email' : 'phone'));
        }}
      >
        {identifierMode === 'phone'
          ? t('auth.useEmailInstead', 'Use email instead')
          : t('auth.usePhoneInstead', 'Use phone instead')}
      </Button>
      {ulFallbackOn && onUniversalLoginFallback ? (
        <Link
          component="button"
          type="button"
          variant="body2"
          disabled={disabled}
          onClick={onUniversalLoginFallback}
          sx={{ alignSelf: 'center', fontWeight: 600, cursor: 'pointer' }}
        >
          {t('auth.gate.signInWithPassword', 'Sign in with password')}
        </Link>
      ) : null}
    </Stack>
  );
};

export default AuthGateIdentifierStep;
