import { activeSignupLanguage } from '../../utils/signupLanguage';
import { formatOtpDestination } from '../../utils/otpDestination';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Paper,
  Stack,
  Typography,
  Divider,
} from '@mui/material';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PinCodeFields } from '../common/PinCodeFields';
import { getAuthOtpCodeLength } from '../../config/authConfig';
import { mapKnownAuthMessage, parseLockoutFromError } from '../../utils/authGateErrors';
import { lockoutMinutesFromMs } from '../../utils/authGateLockoutStorage';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthGate } from '../../contexts/AuthGateContext';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useApiClient } from '../../hooks/useApiClient';
import { useAuthFunnelTracking } from '../../hooks/useAuthFunnelTracking';
import { useClientFlags } from '../../hooks/useClientFlags';
import { validateReturnTo } from '../../utils/returnToValidator';
import { postLoginDestination } from '../../utils/marketingRoutes';
import { activePersonaAuthField } from '../../utils/activePersonaStorage';
import { clearSignupDraft, loadSignupDraft } from '../signup/wizard/useSignupDraft';
import { legacyUserTypeFromPersonas } from '../signup/wizard/types';
import { queueRoleIntro } from '../../utils/roleIntroStorage';
import Logo from '../common/Logo';
import type { OtpChannelChoice } from '../auth/OtpChannelPicker';

/** Placeholder swapped for the destination so it can be rendered in bold. */
const DESTINATION_SLOT = '\u0000';

const primaryButtonSx = {
  mt: 2.5,
  py: 1.4,
  fontSize: '1rem',
  fontWeight: 600,
} as const;

const linkButtonSx = {
  alignSelf: 'center',
  px: 1.5,
  py: 0.75,
  textTransform: 'none',
} as const;

/**
 * Renders the "We sent a code to <destination>" sentence with the masked
 * email/phone emphasised, wherever the locale places it in the sentence.
 */
const DestinationSentence: React.FC<{ template: string; destination: string }> = ({
  template,
  destination,
}) => {
  const [before, ...rest] = template.split(DESTINATION_SLOT);
  if (!rest.length) return <>{template}</>;
  return (
    <>
      {before}
      <Box
        component="span"
        sx={{
          color: 'text.primary',
          fontWeight: 600,
          // Keep the masked email/phone on one line instead of breaking mid-address.
          whiteSpace: 'nowrap',
        }}
      >
        {destination}
      </Box>
      {rest.join(DESTINATION_SLOT)}
    </>
  );
};

const OTP_LENGTH = getAuthOtpCodeLength();

function otpErrorMessage(
  err: any,
  t: (key: string, def: string, opts?: Record<string, unknown>) => string
): string {
  if (err?.response?.status === 429) {
    const lockout = parseLockoutFromError(err);
    return t(
      'auth.gate.lockoutMessage',
      'Too many attempts. For your security, please wait {{minutes}} min before trying again.',
      { minutes: lockoutMinutesFromMs(lockout?.remainingMs ?? 60_000) }
    );
  }
  if (!err?.response) {
    return t('auth.gate.genericError', 'Something went wrong. Please try again.');
  }
  return mapKnownAuthMessage(err.response.data, t);
}

function readResendAtMs(isSignup: boolean): number {
  const raw = sessionStorage.getItem(
    isSignup ? 'pendingSignupResendAvailableAtMs' : 'pendingLoginResendAvailableAtMs'
  );
  const ms = raw ? Number(raw) : NaN;
  return Number.isFinite(ms) ? Math.max(0, ms - Date.now()) : 0;
}

function readChannels(key: string): OtpChannelChoice[] {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is OtpChannelChoice => c === 'email' || c === 'sms'
    );
  } catch {
    return [];
  }
}

function clearLoginSession(): void {
  sessionStorage.removeItem('pendingLoginEmail');
  sessionStorage.removeItem('pendingLoginPhone');
  sessionStorage.removeItem('pendingLoginDestination');
  sessionStorage.removeItem('pendingLoginReturnTo');
  sessionStorage.removeItem('pendingLoginOtpExpiresAtMs');
  sessionStorage.removeItem('pendingLoginOtpChannel');
  sessionStorage.removeItem('pendingLoginAvailableChannels');
  sessionStorage.removeItem('pendingLoginMaskedEmail');
  sessionStorage.removeItem('pendingLoginMaskedPhone');
  sessionStorage.removeItem('pendingLoginResendAvailableAtMs');
}

function clearSignupSessionKeys(): void {
  sessionStorage.removeItem('pendingSignupAttemptId');
  sessionStorage.removeItem('pendingSignupEmail');
  sessionStorage.removeItem('pendingSignupPhone');
  sessionStorage.removeItem('pendingSignupOtpChannel');
  sessionStorage.removeItem('pendingSignupOtpExpiresAtMs');
  sessionStorage.removeItem('pendingSignupUserId');
  sessionStorage.removeItem('pendingSignupAvailableChannels');
  sessionStorage.removeItem('pendingSignupMaskedEmail');
  sessionStorage.removeItem('pendingSignupMaskedPhone');
  sessionStorage.removeItem('pendingSignupResendAvailableAtMs');
}

const OtpAuthPage: React.FC = () => {
  const apiClient = useApiClient();
  const { trackAuthGateDismissed } = useAuthFunnelTracking('otp_auth_page');
  const { flags } = useClientFlags();
  const inappGates = flags.auth_web_inapp_gates ?? false;
  const { openGenericGate } = useAuthGate();
  const { setPasswordlessSession } = useSessionAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [search] = useSearchParams();
  const flow = search.get('flow') || 'login';
  const isSignup = flow === 'signup';
  const attemptId = useMemo(
    () => sessionStorage.getItem('pendingSignupAttemptId') || '',
    []
  );
  const loginEmail = useMemo(
    () => sessionStorage.getItem('pendingLoginEmail') || '',
    []
  );
  const loginPhone = useMemo(
    () => sessionStorage.getItem('pendingLoginPhone') || '',
    []
  );
  const signupEmail = useMemo(
    () => sessionStorage.getItem('pendingSignupEmail') || '',
    []
  );
  const signupPhone = useMemo(
    () => sessionStorage.getItem('pendingSignupPhone') || '',
    []
  );
  const [channel, setChannel] = useState<OtpChannelChoice>(() => {
    if (isSignup) {
      return (
        (sessionStorage.getItem('pendingSignupOtpChannel') as OtpChannelChoice) ||
        (signupPhone ? 'sms' : 'email')
      );
    }
    return (
      (sessionStorage.getItem('pendingLoginOtpChannel') as OtpChannelChoice) ||
      (loginPhone ? 'sms' : 'email')
    );
  });
  const [availableChannels, setAvailableChannels] = useState<OtpChannelChoice[]>(
    () =>
      readChannels(
        isSignup
          ? 'pendingSignupAvailableChannels'
          : 'pendingLoginAvailableChannels'
      )
  );
  const [maskedEmail, setMaskedEmail] = useState(
    () =>
      sessionStorage.getItem(
        isSignup ? 'pendingSignupMaskedEmail' : 'pendingLoginMaskedEmail'
      ) || ''
  );
  const [maskedPhone, setMaskedPhone] = useState(
    () =>
      sessionStorage.getItem(
        isSignup ? 'pendingSignupMaskedPhone' : 'pendingLoginMaskedPhone'
      ) || ''
  );
  const returnTo = useMemo(
    () =>
      validateReturnTo(sessionStorage.getItem('pendingLoginReturnTo') || '/app'),
    []
  );
  const [resendCooldownMs, setResendCooldownMs] = useState(() =>
    readResendAtMs(isSignup)
  );
  const [otp, setOtp] = useState('');
  const [wrongCode, setWrongCode] = useState(false);
  const [focusToken, setFocusToken] = useState(0);
  const verifyingRef = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendBusy, setResendBusy] = useState(false);
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    const key = isSignup
      ? 'pendingSignupOtpExpiresAtMs'
      : 'pendingLoginOtpExpiresAtMs';
    const stored = sessionStorage.getItem(key);
    const expiresAt = stored ? Number(stored) : Date.now() + 15 * 60 * 1000;
    return Math.max(0, expiresAt - Date.now());
  });

  const genericGateOpenedRef = useRef(false);

  useEffect(() => {
    if (genericGateOpenedRef.current || isSignup) return;
    if (loginEmail || loginPhone) return;
    if (!inappGates) return;
    genericGateOpenedRef.current = true;
    openGenericGate();
    navigate(returnTo, { replace: true });
  }, [
    inappGates,
    isSignup,
    loginEmail,
    loginPhone,
    navigate,
    openGenericGate,
    returnTo,
  ]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setRemainingMs((ms) => Math.max(0, ms - 1000));
      setResendCooldownMs((ms) => Math.max(0, ms - 1000));
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const isExpired = remainingMs <= 0;
  const minutes = Math.floor(remainingMs / 1000 / 60);
  const seconds = Math.floor((remainingMs / 1000) % 60);
  const timerLabel = `${minutes}:${String(seconds).padStart(2, '0')}`;

  const clearCode = (wrong: boolean) => {
    setOtp('');
    setWrongCode(wrong);
    setFocusToken((n) => n + 1);
  };

  // Verify exactly once, when the last digit arrives.
  const handleOtpChange = (next: string) => {
    setOtp(next);
    if (next) setWrongCode(false);
    if (next.length === OTP_LENGTH && /^\d+$/.test(next) && !loading && !isExpired) {
      void handleVerify(next);
    }
  };

  const applyDeliveryMeta = (data: {
    channel?: OtpChannelChoice;
    availableChannels?: OtpChannelChoice[];
    maskedEmail?: string;
    maskedPhone?: string;
    expiresAt?: string;
    codeExpiresAt?: string;
    resendAvailableAt?: string;
  }) => {
    if (data.channel) {
      setChannel(data.channel);
      sessionStorage.setItem(
        isSignup ? 'pendingSignupOtpChannel' : 'pendingLoginOtpChannel',
        data.channel
      );
    }
    if (data.availableChannels?.length) {
      setAvailableChannels(data.availableChannels);
      sessionStorage.setItem(
        isSignup
          ? 'pendingSignupAvailableChannels'
          : 'pendingLoginAvailableChannels',
        JSON.stringify(data.availableChannels)
      );
    }
    if (data.maskedEmail) {
      setMaskedEmail(data.maskedEmail);
      sessionStorage.setItem(
        isSignup ? 'pendingSignupMaskedEmail' : 'pendingLoginMaskedEmail',
        data.maskedEmail
      );
    }
    if (data.maskedPhone) {
      setMaskedPhone(data.maskedPhone);
      sessionStorage.setItem(
        isSignup ? 'pendingSignupMaskedPhone' : 'pendingLoginMaskedPhone',
        data.maskedPhone
      );
    }
    const expiresAt = data.codeExpiresAt || data.expiresAt;
    if (data.resendAvailableAt) {
      const resendMs = Date.parse(data.resendAvailableAt);
      if (Number.isFinite(resendMs)) {
        sessionStorage.setItem(
          isSignup ? 'pendingSignupResendAvailableAtMs' : 'pendingLoginResendAvailableAtMs',
          String(resendMs)
        );
        setResendCooldownMs(Math.max(0, resendMs - Date.now()));
      }
    }
    if (expiresAt) {
      const ms = Date.parse(expiresAt) || Date.now() + 10 * 60 * 1000;
      sessionStorage.setItem(
        isSignup ? 'pendingSignupOtpExpiresAtMs' : 'pendingLoginOtpExpiresAtMs',
        String(ms)
      );
      setRemainingMs(Math.max(0, ms - Date.now()));
    }
  };

  const completeSignupVerify = (data: {
    access_token: string;
    id_token?: string;
    token_type: string;
    expires_in: number;
  }) => {
    setPasswordlessSession(data);
    // Brand-new account from the signup wizard: show its role intro once in the app.
    const draftPersonas = loadSignupDraft()?.values?.personas;
    if (draftPersonas?.length) {
      queueRoleIntro(legacyUserTypeFromPersonas(draftPersonas));
    }
    clearSignupDraft();
    clearSignupSessionKeys();
    navigate('/app', { replace: true });
  };

  const completeLoginVerify = (data: {
    access_token: string;
    id_token?: string;
    token_type: string;
    expires_in: number;
  }) => {
    setPasswordlessSession(data);
    clearLoginSession();
    navigate(postLoginDestination(validateReturnTo(returnTo)), {
      replace: true,
    });
  };

  const handleVerify = async (code: string = otp) => {
    if (verifyingRef.current) return;
    verifyingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      if (isSignup) {
        if (!attemptId) {
          setError(
            t(
              'auth.signupFlow.attemptMissing',
              'Verification session expired. Please start signup again.'
            )
          );
          return;
        }
        const res = await apiClient.post('/auth/signup/verify-otp', {
          ...activeSignupLanguage(),
          attemptId,
          otp: code,
        });
        completeSignupVerify(res.data);
        return;
      }

      if (!loginEmail && !loginPhone) {
        setError(
          t(
            'auth.otpLogin.sessionMissing',
            'Login session expired. Please start again.'
          )
        );
        return;
      }
      const payload = loginEmail
        ? { email: loginEmail, otp: code, channel, ...activePersonaAuthField() }
        : { phone_number: loginPhone, otp: code, channel, ...activePersonaAuthField() };
      const res = await apiClient.post('/auth/login/verify-otp', payload);
      completeLoginVerify(res.data);
    } catch (err: any) {
      setError(otpErrorMessage(err, t));
      clearCode(true);
    } finally {
      verifyingRef.current = false;
      setLoading(false);
    }
  };

  const loginIdentifierPayload = ():
    | { email: string }
    | { phone_number: string }
    | null => {
    if (loginEmail) return { email: loginEmail };
    if (loginPhone) return { phone_number: loginPhone };
    return null;
  };

  const handleResend = async (nextChannel?: OtpChannelChoice) => {
    const switching = !!nextChannel && nextChannel !== channel;
    if (resendBusy) return;
    if (!switching && !isExpired && resendCooldownMs > 0) return;
    setResendBusy(true);
    setError(null);
    try {
      if (isSignup) {
        if (!attemptId) {
          setError(
            t(
              'auth.signupFlow.attemptMissing',
              'Verification session expired. Please start signup again.'
            )
          );
          return;
        }
        const res = await apiClient.post('/auth/signup/resend-otp', {
          attemptId,
          ...(nextChannel ? { channel: nextChannel } : {}),
        });
        if (!res.data?.resendAvailableAt) setResendCooldownMs(120 * 1000);
        applyDeliveryMeta(res.data || {});
        clearCode(false);
        return;
      }
      const identifier = loginIdentifierPayload();
      if (!identifier) {
        setError(
          t(
            'auth.otpLogin.sessionMissing',
            'Login session expired. Please start again.'
          )
        );
        return;
      }
      const res = await apiClient.post('/auth/login/start-otp', {
        ...identifier,
        channel: nextChannel || channel,
      });
      applyDeliveryMeta({
        channel: res.data?.channel || nextChannel || channel,
        availableChannels: res.data?.availableChannels,
        maskedEmail: res.data?.maskedEmail,
        maskedPhone: res.data?.maskedPhone,
        codeExpiresAt: res.data?.codeExpiresAt || res.data?.expiresAt,
        resendAvailableAt: res.data?.resendAvailableAt,
      });
      if (!res.data?.resendAvailableAt) setResendCooldownMs(120 * 1000);
      clearCode(false);
    } catch (err: any) {
      setError(
        err?.response
          ? otpErrorMessage(err, t)
          : t('auth.otp.resendFailed', 'Could not resend code. Please try again.')
      );
    } finally {
      setResendBusy(false);
    }
  };

  const alternateChannel = availableChannels.find((c) => c !== channel);
  const displayDestination =
    channel === 'sms'
      ? formatOtpDestination(
          (isSignup ? signupPhone : loginPhone) ||
            maskedPhone ||
            signupPhone ||
            loginPhone
        )
      : (isSignup ? signupEmail : loginEmail) ||
        maskedEmail ||
        signupEmail ||
        loginEmail;

  const resendCooldownSec = Math.ceil(resendCooldownMs / 1000);

  return (
    <Container maxWidth="sm" sx={{ py: { xs: 3, sm: 5 } }}>
      <Paper
        sx={{
          p: { xs: 3, sm: 4.5 },
          borderRadius: 3,
        }}
      >
        <Stack spacing={0}>
          <Logo variant="default" size="medium" />
          <Typography
            variant="h4"
            component="h1"
            sx={{ mt: { xs: 2.5, sm: 3 }, fontWeight: 700 }}
          >
            {t('auth.otp.verificationTitle', 'Enter verification code')}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            <DestinationSentence
              template={
                channel === 'sms'
                  ? t(
                      'auth.otp.loginCodeSms',
                      'We sent a {{count}}-digit code to {{phone}}.',
                      {
                        phone: DESTINATION_SLOT,
                        count: OTP_LENGTH,
                      }
                    )
                  : t(
                      'auth.otp.loginCodeEmail',
                      'We sent a {{count}}-digit code to {{email}}.',
                      { email: DESTINATION_SLOT, count: OTP_LENGTH }
                    )
              }
              destination={displayDestination}
            />
          </Typography>
          {channel === 'sms' && (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ mt: 0.5 }}
            >
              {t(
                'auth.otp.smsMayTake',
                'SMS delivery may take 30-60 seconds.'
              )}
            </Typography>
          )}

          <Box sx={{ mt: { xs: 3, sm: 3.5 } }}>
            <PinCodeFields
              value={otp}
              onChange={handleOtpChange}
              length={OTP_LENGTH}
              disabled={loading || isExpired}
              error={(wrongCode || !!error) && !isExpired}
              focusFirstToken={focusToken}
              boxHeight={64}
              square
              autoFocus
              autoCompleteOneTimeCode
            />
          </Box>
          <Typography
            variant="body2"
            role="timer"
            aria-live="off"
            textAlign="center"
            color={isExpired ? 'error.main' : 'text.secondary'}
            sx={{
              mt: 1.5,
              fontVariantNumeric: 'tabular-nums',
              fontWeight: isExpired ? 600 : 400,
            }}
          >
            {isExpired ? (
              t('auth.otp.expired', 'Code expired')
            ) : (
              <>
                {t('auth.otp.expiresIn', 'Expires in')}{' '}
                <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>
                  {timerLabel}
                </Box>
              </>
            )}
          </Typography>

          {error && !isExpired && (
            <Alert severity="error" role="alert" sx={{ mt: 2 }}>
              {error}
            </Alert>
          )}

          {isExpired ? (
            <Button
              variant="contained"
              size="large"
              fullWidth
              disabled={resendBusy}
              onClick={() => void handleResend()}
              sx={primaryButtonSx}
            >
              {resendBusy
                ? t('common.loading', 'Loading…')
                : t('auth.gate.sendNewCode', 'Send a new code')}
            </Button>
          ) : (
            <>
              <Button
                variant="contained"
                size="large"
                fullWidth
                disabled={loading || otp.length < OTP_LENGTH}
                onClick={() => void handleVerify()}
                sx={primaryButtonSx}
              >
                {loading ? (
                  <CircularProgress size={22} color="inherit" />
                ) : (
                  t('common.verify', 'Verify')
                )}
              </Button>
              <Button
                color="primary"
                disabled={resendBusy || resendCooldownMs > 0}
                onClick={() => void handleResend()}
                sx={{ ...linkButtonSx, mt: 2, fontWeight: 600 }}
              >
                {resendBusy
                  ? t('common.loading', 'Loading…')
                  : resendCooldownMs > 0
                    ? t('auth.otp.resendIn', 'Resend in {{seconds}}s', {
                        seconds: resendCooldownSec,
                      })
                    : t('auth.otp.resend', 'Resend code')}
              </Button>
            </>
          )}
          {alternateChannel ? (
            <Button
              color="primary"
              disabled={resendBusy || isExpired}
              onClick={() => void handleResend(alternateChannel)}
              sx={{ ...linkButtonSx, mt: isExpired ? 2 : 0.25 }}
            >
              {alternateChannel === 'email'
                ? t(
                    'auth.otp.sendToEmailInstead',
                    'Send code to email instead'
                  )
                : t(
                    'auth.otp.sendToPhoneInstead',
                    'Send code to phone instead'
                  )}
            </Button>
          ) : null}
          <Divider sx={{ mt: 2, mb: 1 }} />
          <Button
            color="inherit"
            onClick={() => {
              trackAuthGateDismissed(
                isSignup ? 'otp_signup_abandon' : 'otp_login_abandon'
              );
              navigate(isSignup ? '/signup' : '/');
            }}
            sx={{ ...linkButtonSx, color: 'text.secondary' }}
          >
            {t('auth.otp.changeContact', 'Use a different email or phone')}
          </Button>
        </Stack>
      </Paper>
    </Container>
  );
};

export default OtpAuthPage;
