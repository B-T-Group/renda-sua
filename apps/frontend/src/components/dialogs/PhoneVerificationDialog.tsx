import { useCallback, useEffect, useRef, useState } from 'react';
import { PinCodeFields } from '../common/PinCodeFields';
import { formatOtpDestination } from '../../utils/otpDestination';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  CircularProgress,
  Alert,
  Stack,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import SmsOutlinedIcon from '@mui/icons-material/SmsOutlined';
import { useTwilioVerify } from '../../hooks/useTwilioVerify';
import {
  formatCountdown,
  isPhoneVerifyCooldownCode,
  normalizeUsedChannel,
  parsePhoneVerifyError,
  phoneVerifyErrorText,
  resendChannel,
  type PhoneVerifyChannel,
  type PhoneVerifyError,
} from '../../utils/phoneVerify';

interface PhoneVerificationDialogProps {
  open: boolean;
  phoneNumber: string;
  onClose: () => void;
  onVerified: () => void;
}

type VerificationStep = 'confirm' | 'code-entry' | 'success';
type WaitReason = 'resend' | 'limit';

const RESEND_SECONDS = 60;

export function PhoneVerificationDialog({
  open,
  phoneNumber,
  onClose,
  onVerified,
}: PhoneVerificationDialogProps) {
  const { t } = useTranslation();
  const { startVerification, verifyCode, loading, error, reset } = useTwilioVerify();
  const [step, setStep] = useState<VerificationStep>('confirm');
  const [code, setCode] = useState('');
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [waitReason, setWaitReason] = useState<WaitReason>('resend');
  const [usedChannel, setUsedChannel] = useState<PhoneVerifyChannel | null>(null);
  const [fallbackUsed, setFallbackUsed] = useState(false);
  const [invalidCode, setInvalidCode] = useState(false);
  // One click = one request: ignore clicks while a request is in flight.
  const busyRef = useRef(false);

  useEffect(() => {
    if (!open) {
      setStep('confirm');
      setCode('');
      setWaitSeconds(0);
      setUsedChannel(null);
      setFallbackUsed(false);
      setInvalidCode(false);
      busyRef.current = false;
      reset();
    }
  }, [open, reset]);

  useEffect(() => {
    if (waitSeconds > 0) {
      const timer = setTimeout(() => setWaitSeconds((s) => s - 1), 1000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [waitSeconds]);

  const applyError = useCallback((err: PhoneVerifyError) => {
    if (isPhoneVerifyCooldownCode(err.code) && err.retryAfterSeconds) {
      setWaitReason('limit');
      setWaitSeconds(err.retryAfterSeconds);
    }
  }, []);

  const send = useCallback(
    async (channel: PhoneVerifyChannel, isResend: boolean) => {
      if (busyRef.current || waitSeconds > 0) return;
      busyRef.current = true;
      setInvalidCode(false);
      try {
        const result = await startVerification(phoneNumber, channel);
        setUsedChannel(normalizeUsedChannel(result?.channel));
        setFallbackUsed(Boolean(result?.fallback_used));
        setStep('code-entry');
        if (isResend) setCode('');
        setWaitReason('resend');
        setWaitSeconds(RESEND_SECONDS);
      } catch (err) {
        applyError(parsePhoneVerifyError(err));
      } finally {
        busyRef.current = false;
      }
    },
    [applyError, phoneNumber, startVerification, waitSeconds]
  );

  const handleSendCode = () => void send('whatsapp', false);
  const handleResend = () => void send(resendChannel(usedChannel), true);
  const handleSendSms = () => void send('sms', true);

  const handleVerifyCode = async (submittedCode: string = code) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setInvalidCode(false);
    try {
      const result = await verifyCode(phoneNumber, submittedCode);
      if (result.valid) {
        setStep('success');
        setTimeout(() => {
          onVerified();
          onClose();
        }, 1500);
      } else {
        setInvalidCode(true);
      }
    } catch (err) {
      applyError(parsePhoneVerifyError(err));
    } finally {
      busyRef.current = false;
    }
  };

  const errorInfo = error ? phoneVerifyErrorText(error.code) : null;
  const errorText = errorInfo
    ? t(errorInfo.key, errorInfo.fallback)
    : invalidCode
      ? t('profile.phoneVerifyInvalidCode', 'Invalid or expired code. Please try again.')
      : null;

  const onWhatsApp = usedChannel === 'whatsapp';
  const tryAgainLabel = t('profile.phoneVerifyTryAgainIn', 'Try again in {{time}}', {
    time: formatCountdown(waitSeconds),
  });

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{t('profile.phoneVerifyDialogTitle', 'Verify your phone number')}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {errorText && <Alert severity="error">{errorText}</Alert>}

          {step === 'confirm' && (
            <>
              <Typography variant="body2" color="text.secondary">
                {t(
                  'profile.phoneVerifyConfirmMessage',
                  'We will send a verification code by WhatsApp, or by text message if WhatsApp isn’t available, to:'
                )}
              </Typography>
              <Typography variant="body1" sx={{ fontWeight: 600 }}>
                {formatOtpDestination(phoneNumber)}
              </Typography>
            </>
          )}

          {step === 'code-entry' && (
            <>
              <Stack direction="row" spacing={1} alignItems="center">
                {onWhatsApp ? (
                  <WhatsAppIcon fontSize="small" sx={{ color: 'success.main' }} />
                ) : (
                  <SmsOutlinedIcon fontSize="small" sx={{ color: 'primary.main' }} />
                )}
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {onWhatsApp
                    ? t(
                        'profile.phoneVerifySentWhatsApp',
                        'We sent a code on WhatsApp to {{phone}}.',
                        {
                          phone: formatOtpDestination(phoneNumber),
                        }
                      )
                    : t(
                        'profile.phoneVerifySentSms',
                        'We sent a code by text message to {{phone}}.',
                        {
                          phone: formatOtpDestination(phoneNumber),
                        }
                      )}
                </Typography>
              </Stack>
              {fallbackUsed && (
                <Typography variant="caption" color="text.secondary">
                  {t(
                    'profile.phoneVerifySentSmsFallback',
                    'WhatsApp isn’t available for this number, so we sent a text message instead.'
                  )}
                </Typography>
              )}
              <Typography variant="body2" color="text.secondary">
                {t('profile.phoneVerifyEnterCode', 'Enter the 4-digit code.')}
              </Typography>
              <PinCodeFields
                value={code}
                onChange={(next) => {
                  setCode(next);
                  setInvalidCode(false);
                }}
                onComplete={(next) => void handleVerifyCode(next)}
                length={4}
                disabled={loading}
                error={!!errorText}
                autoFocus
                autoCompleteOneTimeCode
              />
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
                <Button
                  size="small"
                  onClick={handleResend}
                  disabled={waitSeconds > 0 || loading}
                >
                  {waitSeconds > 0
                    ? waitReason === 'limit'
                      ? tryAgainLabel
                      : t('profile.phoneVerifyResendIn', 'Resend in {{seconds}}s', {
                          seconds: waitSeconds,
                        })
                    : t('profile.phoneVerifyResend', 'Resend code')}
                </Button>
                {onWhatsApp && (
                  <Button size="small" onClick={handleSendSms} disabled={waitSeconds > 0 || loading}>
                    {t('profile.phoneVerifySwitchToSms', 'Send by text message instead')}
                  </Button>
                )}
              </Box>
            </>
          )}

          {step === 'success' && (
            <Alert severity="success">
              {t('profile.phoneVerifySuccess', 'Phone number verified successfully')}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{
          // Narrow screens: primary action on top, full width, so long FR labels don't wrap.
          flexDirection: { xs: 'column-reverse', sm: 'row' },
          alignItems: { xs: 'stretch', sm: 'center' },
          gap: 1,
          '& > :not(style) ~ :not(style)': { ml: 0 },
        }}
      >
        <Button onClick={onClose} disabled={loading || step === 'success'}>
          {step === 'success' ? t('common.close', 'Close') : t('common.cancel', 'Cancel')}
        </Button>
        {step === 'confirm' && (
          <Button
            onClick={handleSendCode}
            variant="contained"
            disabled={loading || waitSeconds > 0}
            startIcon={loading ? <CircularProgress size={20} /> : undefined}
          >
            {waitSeconds > 0
              ? tryAgainLabel
              : t('profile.phoneVerifySendCode', 'Send verification code')}
          </Button>
        )}
        {step === 'code-entry' && (
          <Button
            onClick={() => void handleVerifyCode()}
            variant="contained"
            disabled={code.length !== 4 || loading}
            startIcon={loading ? <CircularProgress size={20} /> : undefined}
          >
            {t('profile.phoneVerifySubmit', 'Verify')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
