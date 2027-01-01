import CloseRounded from '@mui/icons-material/CloseRounded';
import { formatOtpDestination } from '../../utils/otpDestination';
import PhoneAndroidRounded from '@mui/icons-material/PhoneAndroidRounded';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import { isValidPhoneNumber } from 'libphonenumber-js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../hooks/useApiClient';
import { useOptionalUserProfileContext } from '../../contexts/UserProfileContext';
import { useMarket } from '../../contexts/MarketContext';
import CountryPhoneNumberInput from '../common/CountryPhoneNumberInput';
import { PinCodeFields } from '../common/PinCodeFields';
import { getAuthOtpCodeLength } from '../../config/authConfig';
import { getDialCodeForActiveCountry, isActivePhoneCountry } from '../../constants/activeCountries';
import { getBrowserDefaultCountryCode } from '../../utils/authDefaults';
import { formatTimerMmSs } from '../../utils/authGateTiming';
import { PhoneNumberRequiredDialog } from './PhoneNumberRequiredDialog';

type Step = 'phone' | 'code';

/**
 * The phone can sign in when the backend says so (`phone_signin_capable`: verified or legacy).
 * Older backends without the field fall back to "has a verified phone".
 */
function hasSigninPhone(user: {
  phone_number?: string | null;
  phone_number_verified?: boolean | null;
  phone_signin_capable?: boolean | null;
}): boolean {
  if (typeof user.phone_signin_capable === 'boolean') return user.phone_signin_capable;
  return !!user.phone_number && user.phone_number_verified === true;
}

/** Market country, then browser region, then Cameroon (never a market we don't serve). */
function defaultCountry(marketCountry?: string | null): string {
  for (const raw of [marketCountry, getBrowserDefaultCountryCode()]) {
    const code = String(raw || '').trim().toUpperCase();
    if (code && isActivePhoneCountry(code)) return code;
  }
  return 'CM';
}

/**
 * #338 decision 2 + P5: signed-in users with no email and no confirmed phone (accounts that
 * can only sign in with a password) are asked to add a phone so they can sign in with a code.
 * The number is texted a code and only saved once the code matches
 * (`POST /users/me/phone/verification/{start,confirm}`). Dismiss lasts for the page session.
 */
export function AddPhoneBanner() {
  const { t } = useTranslation();
  const apiClient = useApiClient();
  const profile = useOptionalUserProfileContext();
  const { selectedMarket } = useMarket();
  const otpLength = getAuthOtpCodeLength();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [step, setStep] = useState<Step>('phone');
  const [phoneCountry, setPhoneCountry] = useState(() =>
    defaultCountry(selectedMarket?.countryCode)
  );
  const countryTouched = useRef(false);
  const [phoneNationalNumber, setPhoneNationalNumber] = useState('');
  const [code, setCode] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [resendAtMs, setResendAtMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmingRef = useRef(false);

  const phoneE164 = useMemo(() => {
    const dial = getDialCodeForActiveCountry(phoneCountry);
    const digits = phoneNationalNumber.replace(/\D/g, '');
    return dial && digits ? `+${dial}${digits}` : '';
  }, [phoneCountry, phoneNationalNumber]);

  const isPhoneValid = useMemo(() => {
    if (!phoneE164) return false;
    try {
      return isValidPhoneNumber(phoneE164);
    } catch {
      return false;
    }
  }, [phoneE164]);

  const user = profile?.profile;
  const shouldShow =
    !!user &&
    !user.email &&
    !hasSigninPhone(user) &&
    !dismissed;

  useEffect(() => {
    if (countryTouched.current) return;
    setPhoneCountry(defaultCountry(selectedMarket?.countryCode));
  }, [selectedMarket]);

  useEffect(() => {
    if (step !== 'code') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [step]);

  const mapError = useCallback(
    (err: any): string => {
      const status = err?.response?.status;
      const apiCode = err?.response?.data?.code;
      if (status === 409) {
        return t('auth.addPhoneBanner.phoneTaken', 'This phone number is already in use');
      }
      if (status === 429) {
        const seconds = Number(err?.response?.data?.retryAfterSeconds);
        const minutes = Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds / 60)) : 1;
        return apiCode === 'LOCKED'
          ? t(
              'auth.gate.lockoutMessage',
              'Too many attempts. For your security, please wait {{minutes}} min before trying again.',
              { minutes }
            )
          : t(
              'auth.gate.tooManyAttemptsCooldown',
              "You've asked for too many codes. Try again in {{minutes}} min.",
              { minutes }
            );
      }
      if (apiCode === 'INVALID_CODE') {
        return t('auth.gate.invalidCode', 'That code isn’t right. Please try again.');
      }
      if (apiCode === 'NO_PENDING_VERIFICATION') {
        return t('auth.addPhoneBanner.codeExpired', 'This code has expired. Send a new code.');
      }
      if (status === 400) {
        return t(
          'auth.addPhoneBanner.phoneInvalid',
          'Please enter a valid phone number for the selected country.'
        );
      }
      return t('auth.addPhoneFailed', 'Failed to add phone number');
    },
    [t]
  );

  const sendCode = useCallback(async () => {
    setError(null);
    if (!isPhoneValid) return;
    setBusy(true);
    try {
      const { data } = await apiClient.post('/users/me/phone/verification/start', {
        phoneNumber: phoneE164,
      });
      if (data?.alreadyVerified) {
        setOpen(false);
        setDismissed(true);
        await profile?.refetch();
        return;
      }
      setMaskedPhone(data?.maskedPhone || phoneE164);
      const resendAt = data?.resendAvailableAt ? Date.parse(data.resendAvailableAt) : NaN;
      setResendAtMs(Number.isFinite(resendAt) ? resendAt : Date.now() + 90_000);
      setNowMs(Date.now());
      setCode('');
      setStep('code');
    } catch (err: any) {
      setError(mapError(err));
    } finally {
      setBusy(false);
    }
  }, [apiClient, isPhoneValid, mapError, phoneE164, profile]);

  const confirmCode = useCallback(
    async (value: string) => {
      if (confirmingRef.current) return;
      confirmingRef.current = true;
      setError(null);
      setBusy(true);
      try {
        await apiClient.post('/users/me/phone/verification/confirm', {
          phoneNumber: phoneE164,
          code: value,
        });
        setOpen(false);
        setDismissed(true);
        setPhoneNationalNumber('');
        await profile?.refetch();
      } catch (err: any) {
        setError(mapError(err));
        setCode('');
      } finally {
        confirmingRef.current = false;
        setBusy(false);
      }
    },
    [apiClient, mapError, phoneE164, profile]
  );

  const handleCodeChange = useCallback(
    (next: string) => {
      setCode(next);
      if (next.length === otpLength && !busy) void confirmCode(next);
    },
    [busy, confirmCode, otpLength]
  );

  const closeDialog = useCallback(() => {
    setOpen(false);
    setStep('phone');
    setError(null);
  }, []);

  if (!shouldShow) return null;

  const resendMs = Math.max(0, resendAtMs - nowMs);

  return (
    <>
      <PhoneNumberRequiredDialog />
      <Alert
        severity="info"
        icon={<PhoneAndroidRounded fontSize="small" />}
        sx={{ borderRadius: 0 }}
        action={
          <Stack direction="row" spacing={1} alignItems="center">
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              onClick={() => {
                setError(null);
                setStep('phone');
                setOpen(true);
              }}
            >
              {t('auth.addPhoneBanner.cta', 'Add phone')}
            </Button>
            <IconButton
              size="small"
              onClick={() => setDismissed(true)}
              aria-label={t('common.close', 'Close')}
            >
              <CloseRounded fontSize="small" />
            </IconButton>
          </Stack>
        }
      >
        {t(
          'auth.addPhoneBanner.message',
          'Add a phone to sign in with a code, no password needed.'
        )}
      </Alert>

      <Dialog open={open} onClose={busy ? undefined : closeDialog} maxWidth="xs" fullWidth>
        <DialogTitle>
          {step === 'phone'
            ? t('auth.addPhoneBanner.dialogTitle', 'Add your phone')
            : t('auth.addPhoneBanner.confirmTitle', 'Confirm your phone')}
        </DialogTitle>
        <DialogContent>
          {step === 'phone' ? (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Typography variant="body2" color="text.secondary">
                {t(
                  'auth.addPhoneBanner.dialogDesc',
                  'We’ll text a code to this number to confirm it’s yours.'
                )}
              </Typography>
              {error && <Alert severity="error">{error}</Alert>}
              <CountryPhoneNumberInput
                countryCode={phoneCountry}
                onCountryCodeChange={(next) => {
                  countryTouched.current = true;
                  setPhoneCountry(next);
                }}
                nationalNumber={phoneNationalNumber}
                onNationalNumberChange={setPhoneNationalNumber}
                countryLabel={t('auth.phoneCountry', 'Country')}
                phoneLabel={t('auth.phoneNumber', 'Phone Number')}
                invalidPhoneMessage={t(
                  'auth.addPhoneBanner.phoneInvalid',
                  'Please enter a valid phone number for the selected country.'
                )}
                isPhoneValid={isPhoneValid}
                disabled={busy}
              />
            </Stack>
          ) : (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Typography variant="body2" color="text.secondary">
                {t(
                  'auth.addPhoneBanner.codeSent',
                  'Enter the code we sent to {{phone}}.',
                  {
                    phone: formatOtpDestination(phoneE164 || maskedPhone),
                  }
                )}
              </Typography>
              <PinCodeFields
                value={code}
                onChange={handleCodeChange}
                length={otpLength}
                disabled={busy}
                autoFocus
                autoCompleteOneTimeCode
                error={!!error}
              />
              {error && (
                <Alert severity="error" role="alert">
                  {error}
                </Alert>
              )}
              <Typography variant="caption" color="text.secondary" textAlign="center">
                {t(
                  'auth.addPhoneBanner.savedOnlyWhenConfirmed',
                  'We only save your number once it’s confirmed.'
                )}
              </Typography>
              <Button
                variant="text"
                disabled={busy || resendMs > 0}
                onClick={() => void sendCode()}
              >
                {resendMs > 0
                  ? t('auth.gate.resendIn', 'Resend in {{time}}', {
                      time: formatTimerMmSs(resendMs),
                    })
                  : t('auth.otp.resend', 'Resend code')}
              </Button>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          {step === 'phone' ? (
            <>
              <Button onClick={closeDialog} disabled={busy}>
                {t('common.cancel', 'Cancel')}
              </Button>
              <Button
                variant="contained"
                onClick={() => void sendCode()}
                disabled={busy || !isPhoneValid}
              >
                {busy
                  ? t('common.loading', 'Loading…')
                  : t('auth.addPhoneBanner.sendCode', 'Send code')}
              </Button>
            </>
          ) : (
            <>
              <Button
                onClick={() => {
                  setStep('phone');
                  setError(null);
                }}
                disabled={busy}
              >
                {t('auth.addPhoneBanner.changeNumber', 'Change number')}
              </Button>
              <Button
                variant="contained"
                onClick={() => void confirmCode(code)}
                disabled={busy || code.length < otpLength}
              >
                {busy ? t('common.loading', 'Loading…') : t('common.confirm', 'Confirm')}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
}
