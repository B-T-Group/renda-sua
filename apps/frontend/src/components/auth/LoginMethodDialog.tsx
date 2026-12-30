import CloseRounded from '@mui/icons-material/CloseRounded';
import EmailOutlined from '@mui/icons-material/EmailOutlined';
import SmsOutlined from '@mui/icons-material/SmsOutlined';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogContent,
  IconButton,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useOptionalAuthGate } from '../../contexts/AuthGateContext';
import { useApiClient } from '../../hooks/useApiClient';
import { useAuthFunnelTracking } from '../../hooks/useAuthFunnelTracking';
import {
  getBrowserDefaultCountryCode,
  getDefaultLoginMethod,
  LoginIdentifierMode,
} from '../../utils/authDefaults';
import { mapKnownAuthMessage, parseLockoutFromError } from '../../utils/authGateErrors';
import { lockoutMinutesFromMs } from '../../utils/authGateLockoutStorage';
import { useLoginPhoneEntry } from '../../hooks/useLoginPhoneEntry';
import CountryPhoneNumberInput from '../common/CountryPhoneNumberInput';
import { validateReturnTo } from '../../utils/returnToValidator';
import {
  postLoginDestination,
  isMarketingPath,
} from '../../utils/marketingRoutes';
import Logo from '../common/Logo';
import { getAuthOtpCodeLength } from '../../config/authConfig';
import SocialAuthButtons from './SocialAuthButtons';
import {
  OtpChannelPicker,
  type OtpChannelChoice,
} from './OtpChannelPicker';

export interface LoginMethodDialogProps {
  open: boolean;
  onClose: () => void;
  /** Post-login redirect; defaults to current path or `/app`. */
  returnTo?: string;
}

type LoginOtpOptionsResponse = {
  success: boolean;
  defaultChannel: OtpChannelChoice;
  availableChannels: OtpChannelChoice[];
  maskedEmail?: string;
  maskedPhone?: string;
};

type LoginStartResponse = LoginOtpOptionsResponse & {
  channel: OtpChannelChoice;
  codeExpiresAt?: string;
  resendAvailableAt?: string;
};

function loginErrorMessage(
  err: any,
  t: (key: string, def: string, opts?: Record<string, unknown>) => string
): string {
  const status = err?.response?.status;
  if (status === 404) {
    return t(
      'auth.loginNoAccount',
      'We couldn’t find an account with that email or phone. Check it or sign up.'
    );
  }
  if (status === 429) {
    const lockout = parseLockoutFromError(err);
    return t(
      'auth.gate.lockoutMessage',
      'Too many attempts. For your security, please wait {{minutes}} min before trying again.',
      { minutes: lockoutMinutesFromMs(lockout?.remainingMs ?? 60_000) }
    );
  }
  if (!err?.response) {
    return t('auth.loginError', 'We couldn’t send your code. Please try again.');
  }
  return mapKnownAuthMessage(err.response.data, t);
}

type PendingContact = { email?: string; phone_number?: string };

function resolveReturnTo(returnTo?: string): string {
  if (returnTo) return validateReturnTo(returnTo);
  if (typeof window === 'undefined') return '/app';
  const path = `${window.location.pathname}${window.location.search}`;
  return validateReturnTo(path) || '/app';
}

function persistLoginOtpSession(input: {
  contact: PendingContact;
  channel: OtpChannelChoice;
  availableChannels: OtpChannelChoice[];
  maskedEmail?: string;
  maskedPhone?: string;
  returnTo: string;
  codeExpiresAt?: string;
  resendAvailableAt?: string;
}): void {
  sessionStorage.removeItem('pendingLoginEmail');
  sessionStorage.removeItem('pendingLoginPhone');
  if (input.contact.email) {
    sessionStorage.setItem('pendingLoginEmail', input.contact.email);
  }
  if (input.contact.phone_number) {
    sessionStorage.setItem('pendingLoginPhone', input.contact.phone_number);
  }
  sessionStorage.setItem('pendingLoginOtpChannel', input.channel);
  sessionStorage.setItem(
    'pendingLoginAvailableChannels',
    JSON.stringify(input.availableChannels)
  );
  if (input.maskedEmail) {
    sessionStorage.setItem('pendingLoginMaskedEmail', input.maskedEmail);
  } else {
    sessionStorage.removeItem('pendingLoginMaskedEmail');
  }
  if (input.maskedPhone) {
    sessionStorage.setItem('pendingLoginMaskedPhone', input.maskedPhone);
  } else {
    sessionStorage.removeItem('pendingLoginMaskedPhone');
  }
  const destination =
    input.channel === 'sms'
      ? input.maskedPhone || input.contact.phone_number || ''
      : input.maskedEmail || input.contact.email || '';
  sessionStorage.setItem('pendingLoginDestination', destination);
  const expiresAtMs = input.codeExpiresAt ? Date.parse(input.codeExpiresAt) : NaN;
  sessionStorage.setItem(
    'pendingLoginOtpExpiresAtMs',
    String(Number.isFinite(expiresAtMs) ? expiresAtMs : Date.now() + 10 * 60 * 1000)
  );
  const resendAtMs = input.resendAvailableAt ? Date.parse(input.resendAvailableAt) : NaN;
  if (Number.isFinite(resendAtMs)) {
    sessionStorage.setItem('pendingLoginResendAvailableAtMs', String(resendAtMs));
  } else {
    sessionStorage.removeItem('pendingLoginResendAvailableAtMs');
  }
  sessionStorage.setItem(
    'pendingLoginReturnTo',
    validateReturnTo(input.returnTo)
  );
}

const LegacyLoginMethodDialog: React.FC<LoginMethodDialogProps> = ({
  open,
  onClose,
  returnTo,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const navigate = useNavigate();
  const apiClient = useApiClient();
  const { trackAuthGateDismissed } = useAuthFunnelTracking('login_method_dialog');
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const resolvedReturnTo = resolveReturnTo(returnTo);

  const browserCountry = getBrowserDefaultCountryCode();
  const otpLength = getAuthOtpCodeLength();
  const [identifierMode, setIdentifierMode] = useState<LoginIdentifierMode>(() =>
    getDefaultLoginMethod(browserCountry)
  );
  const [emailValue, setEmailValue] = useState('');
  const phone = useLoginPhoneEntry();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<'identifier' | 'channel'>('identifier');
  const [pendingContact, setPendingContact] = useState<PendingContact | null>(
    null
  );
  const [channelOptions, setChannelOptions] =
    useState<LoginOtpOptionsResponse | null>(null);
  const [selectedChannel, setSelectedChannel] =
    useState<OtpChannelChoice>('email');

  const resetChannelStep = useCallback(() => {
    setStep('identifier');
    setPendingContact(null);
    setChannelOptions(null);
  }, []);

  const startLogin = useCallback(
    async (contactInfo: PendingContact, channel?: OtpChannelChoice) => {
      setSubmitting(true);
      setError(null);
      try {
        const { data } = await apiClient.post<LoginStartResponse>(
          '/auth/login/start-otp',
          { ...contactInfo, ...(channel ? { channel } : {}) },
          { headers: { 'X-Client-Platform': 'web' } }
        );
        persistLoginOtpSession({
          contact: contactInfo,
          channel: data.channel || channel || (contactInfo.email ? 'email' : 'sms'),
          availableChannels: data.availableChannels || [
            contactInfo.email ? 'email' : 'sms',
          ],
          maskedEmail: data.maskedEmail,
          maskedPhone: data.maskedPhone,
          returnTo: resolvedReturnTo,
          codeExpiresAt: data.codeExpiresAt,
          resendAvailableAt: data.resendAvailableAt,
        });
        navigate(`/auth/otp?flow=login`);
        onClose();
        resetChannelStep();
      } catch (err: any) {
        setError(loginErrorMessage(err, t));
      } finally {
        setSubmitting(false);
      }
    },
    [apiClient, navigate, onClose, resetChannelStep, resolvedReturnTo, t]
  );

  const lookupOptionsThenContinue = useCallback(
    async (contactInfo: PendingContact) => {
      setSubmitting(true);
      setError(null);
      try {
        const { data } = await apiClient.post<LoginOtpOptionsResponse>(
          '/auth/login/otp-options',
          contactInfo,
          { headers: { 'X-Client-Platform': 'web' } }
        );
        const channels = data.availableChannels || [];
        if (channels.length <= 1) {
          await startLogin(contactInfo, data.defaultChannel);
          return;
        }
        setPendingContact(contactInfo);
        setChannelOptions(data);
        setSelectedChannel(data.defaultChannel);
        setStep('channel');
        setSubmitting(false);
      } catch (err: any) {
        setSubmitting(false);
        setError(loginErrorMessage(err, t));
      }
    },
    [apiClient, startLogin, t]
  );

  const handlePrimaryContinue = useCallback(() => {
    if (step === 'channel' && pendingContact) {
      void startLogin(pendingContact, selectedChannel);
      return;
    }
    if (identifierMode === 'phone') {
      if (!phone.nationalNumber) {
        setError(t('auth.phoneRequired', 'Please enter your phone number'));
        return;
      }
      if (!phone.e164) {
        phone.setShowError(true);
        return;
      }
      void lookupOptionsThenContinue({ phone_number: phone.e164 });
      return;
    }
    const trimmed = emailValue.trim().toLowerCase();
    if (!trimmed) {
      setError(t('auth.emailRequired', 'Please enter your email address'));
      return;
    }
    if (!trimmed.includes('@')) {
      setError(t('auth.emailInvalid', 'Please enter a valid email address'));
      return;
    }
    void lookupOptionsThenContinue({ email: trimmed });
  }, [
    emailValue,
    identifierMode,
    lookupOptionsThenContinue,
    pendingContact,
    phone,
    selectedChannel,
    startLogin,
    step,
    t,
  ]);

  const switchToEmail = useCallback(() => {
    setIdentifierMode('email');
    setError(null);
    resetChannelStep();
  }, [resetChannelStep]);

  const switchToPhone = useCallback(() => {
    setIdentifierMode('phone');
    setError(null);
    resetChannelStep();
  }, [resetChannelStep]);

  const handleDismiss = useCallback(() => {
    trackAuthGateDismissed('login_method_dialog');
    onClose();
  }, [onClose, trackAuthGateDismissed]);

  const handleSignup = useCallback(() => {
    onClose();
    navigate('/signup');
  }, [navigate, onClose]);

  const primaryLabel = useMemo(() => {
    return t('auth.sendCodeButton', 'Send code');
  }, [t]);

  const primaryHint = useMemo(() => {
    if (identifierMode === 'phone') {
      return t('auth.gate.hintPhone', 'We’ll text you a {{count}}-digit code.', {
        count: otpLength,
      });
    }
    return t('auth.gate.hintEmail', 'We’ll email you a {{count}}-digit code.', {
      count: otpLength,
    });
  }, [identifierMode, otpLength, t]);

  const PrimaryIcon = identifierMode === 'phone' ? SmsOutlined : EmailOutlined;

  const handleKeyPress = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !submitting) {
        handlePrimaryContinue();
      }
    },
    [submitting, handlePrimaryContinue]
  );

  return (
    <Dialog
      open={open}
      onClose={submitting ? undefined : handleDismiss}
      fullWidth
      maxWidth="xs"
      fullScreen={fullScreen}
      aria-labelledby="login-method-dialog-title"
      slotProps={{
        backdrop: { sx: { backdropFilter: 'blur(6px)' } },
        paper: {
          sx: {
            borderRadius: fullScreen ? 0 : 3,
            maxWidth: fullScreen ? '100%' : 400,
            width: '100%',
            overflow: 'hidden',
          },
        },
      }}
    >
      <Box
        sx={{
          position: 'relative',
          px: 3,
          pt: fullScreen ? 4 : 3,
          pb: 1,
          textAlign: 'center',
        }}
      >
        <IconButton
          aria-label={t('common.close', 'Close')}
          onClick={handleDismiss}
          disabled={submitting}
          size="small"
          sx={{
            position: 'absolute',
            top: fullScreen ? 12 : 8,
            right: 8,
            color: 'text.secondary',
          }}
        >
          <CloseRounded />
        </IconButton>

        <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2.5 }}>
          <Logo size="medium" />
        </Box>

        <Typography
          id="login-method-dialog-title"
          variant="h5"
          component="h2"
          sx={{ fontWeight: 800, letterSpacing: -0.3, mb: 0.75 }}
        >
          {t('auth.login', 'Login')}
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ lineHeight: 1.5, px: 1 }}
        >
          {step === 'channel'
            ? t(
                'auth.otp.chooseChannelSubtitle',
                'Choose where we should send your login code.'
              )
            : t(
                'auth.loginSubtitle',
                'Sign in with a one-time code sent to your email or phone.'
              )}
        </Typography>
      </Box>

      <DialogContent sx={{ px: 3, pb: fullScreen ? 4 : 3, pt: 2 }}>
        <Stack spacing={2}>
          {step !== 'channel' && (
            <SocialAuthButtons
              surface="login"
              returnTo={resolveReturnTo(returnTo)}
              disabled={submitting}
            />
          )}
          {error && (
            <Alert severity="error" onClose={() => setError(null)}>
              {error}
            </Alert>
          )}

          {step === 'channel' && channelOptions ? (
            <OtpChannelPicker
              value={selectedChannel}
              onChange={setSelectedChannel}
              availableChannels={channelOptions.availableChannels}
              maskedEmail={channelOptions.maskedEmail}
              maskedPhone={channelOptions.maskedPhone}
              disabled={submitting}
            />
          ) : (
            <Box
              sx={{
                border: 1,
                borderColor: 'divider',
                borderRadius: 2.5,
                p: 2,
                bgcolor: alpha(theme.palette.primary.main, 0.03),
              }}
            >
              <Stack
                direction="row"
                spacing={1.5}
                alignItems="flex-start"
                sx={{ mb: 2 }}
              >
                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    bgcolor: alpha(theme.palette.primary.main, 0.12),
                    color: 'primary.main',
                  }}
                >
                  <PrimaryIcon fontSize="small" />
                </Box>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography
                    variant="subtitle1"
                    fontWeight={700}
                    sx={{ mb: 0.25 }}
                  >
                    {identifierMode === 'phone'
                      ? t('auth.phoneLoginTitle', 'Continue with phone')
                      : t('auth.emailOtpLoginTitle', 'Continue with email code')}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ lineHeight: 1.45 }}
                  >
                    {primaryHint}
                  </Typography>
                </Box>
              </Stack>

              {identifierMode === 'phone' ? (
                <Box onKeyDown={handleKeyPress}>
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
                    disabled={submitting}
                  />
                </Box>
              ) : (
                <TextField
                  fullWidth
                  type="email"
                  placeholder={t('auth.emailPlaceholder', 'you@example.com')}
                  value={emailValue}
                  onChange={(e) => setEmailValue(e.target.value)}
                  onKeyPress={handleKeyPress}
                  disabled={submitting}
                  autoFocus
                  inputProps={{ inputMode: 'email' }}
                  sx={{
                    '& .MuiOutlinedInput-root': { borderRadius: 2 },
                  }}
                />
              )}
            </Box>
          )}

          <Button
            variant="contained"
            size="large"
            fullWidth
            disabled={submitting}
            onClick={handlePrimaryContinue}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              py: 1.4,
              borderRadius: 2,
              boxShadow: 'none',
              '&:hover': { boxShadow: 'none' },
            }}
          >
            {submitting ? t('common.loading', 'Loading…') : primaryLabel}
          </Button>

          {step === 'channel' ? (
            <Button
              variant="text"
              color="primary"
              disabled={submitting}
              onClick={resetChannelStep}
              sx={{ textTransform: 'none', fontWeight: 600, alignSelf: 'center' }}
            >
              {t('auth.otp.backToIdentifier', 'Use a different email or phone')}
            </Button>
          ) : (
            <Button
              variant="text"
              color="primary"
              disabled={submitting}
              onClick={identifierMode === 'phone' ? switchToEmail : switchToPhone}
              sx={{ textTransform: 'none', fontWeight: 600, alignSelf: 'center' }}
            >
              {identifierMode === 'phone'
                ? t('auth.useEmailInstead', 'Use email instead')
                : t('auth.usePhoneInstead', 'Use phone instead')}
            </Button>
          )}

          <Box
            sx={{
              borderTop: 1,
              borderColor: 'divider',
              pt: 2.5,
              mt: 0.5,
              textAlign: 'center',
            }}
          >
            <Typography variant="body2" color="text.primary" sx={{ mb: 1.25 }}>
              {t('auth.noAccount', 'No account yet?')}
            </Typography>
            <Button
              variant="outlined"
              fullWidth
              disabled={submitting}
              onClick={handleSignup}
              sx={{
                textTransform: 'none',
                fontWeight: 600,
                py: 1.1,
                borderRadius: 2,
              }}
            >
              {t('auth.signUp', 'Sign up')}
            </Button>
          </Box>
        </Stack>
      </DialogContent>
    </Dialog>
  );
};

/**
 * #338: when the in-app gate is on for this market (`auth_web_inapp_gates`), every
 * "Sign in" entry that opens this dialog (header, signup wizard, buy-now secondary CTA,
 * page CTAs) is routed to the gate instead: auth flow v2 (uniform start, finish_account
 * for new identifiers, Universal Login fallback link). The legacy dialog below uses the
 * v1 otp-options / start-otp endpoints, which reveal whether an account exists, so it
 * only renders while the flag is off.
 */
const LoginMethodDialog: React.FC<LoginMethodDialogProps> = (props) => {
  const { open, onClose, returnTo } = props;
  const gate = useOptionalAuthGate();
  const navigate = useNavigate();
  const gateOn = gate?.flagOn === true;
  const gateRef = useRef(gate);
  gateRef.current = gate;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || !gateOn || !gateRef.current) return;
    onCloseRef.current();
    const target = returnTo ? validateReturnTo(returnTo) : '';
    let destination = target ? postLoginDestination(target) : '';
    if (!destination && isMarketingPath(window.location.pathname)) {
      destination = postLoginDestination(
        window.location.pathname + window.location.search
      );
    }
    void gateRef.current.requireAuth({
      context: 'generic',
      entry: 'login_dialog',
      run: destination ? () => navigate(destination) : undefined,
    });
  }, [gateOn, navigate, open, returnTo]);

  if (gateOn) return null;
  return <LegacyLoginMethodDialog {...props} />;
};

export default LoginMethodDialog;

