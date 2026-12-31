import { Alert, Button, Stack, Typography } from '@mui/material';
import { formatOtpDestination } from '../../utils/otpDestination';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PinCodeFields } from '../common/PinCodeFields';
import { getAuthOtpCodeLength } from '../../config/authConfig';
import type { AuthGateFlowState } from '../../hooks/useAuthGateOtp';
import { formatTimerMmSs } from '../../utils/authGateTiming';

export interface AuthGateCodeStepProps {
  flow: AuthGateFlowState;
  busy?: boolean;
  error: string | null;
  onClearError: () => void;
  onBack: () => void;
  onResend: () => void;
  /** Resolves true when the code was accepted (the gate moves on). */
  onVerify: (otp: string) => Promise<boolean> | boolean | void;
}

const AuthGateCodeStep: React.FC<AuthGateCodeStepProps> = ({
  flow,
  busy,
  error,
  onClearError,
  onBack,
  onResend,
  onVerify,
}) => {
  const { t } = useTranslation();
  const otpLength = getAuthOtpCodeLength();
  const [otp, setOtp] = useState('');
  const [wrong, setWrong] = useState(false);
  const [focusToken, setFocusToken] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const submittingRef = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // A new code was sent (resend): start clean.
  useEffect(() => {
    setOtp('');
    setWrong(false);
    setFocusToken((n) => n + 1);
  }, [flow.flowId, flow.codeExpiresAtMs]);

  const expiresMs = Math.max(0, flow.codeExpiresAtMs - nowMs);
  const resendMs = Math.max(0, flow.resendAvailableAtMs - nowMs);
  const isExpired = expiresMs <= 0;
  const destination =
    flow.channel === 'sms'
      ? formatOtpDestination(flow.phone_number || flow.maskedPhone)
      : flow.email || flow.maskedEmail;

  const submit = useCallback(
    async (code: string) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      try {
        const ok = await onVerify(code);
        if (ok === false) {
          setOtp('');
          setWrong(true);
          setFocusToken((n) => n + 1);
        }
      } finally {
        submittingRef.current = false;
      }
    },
    [onVerify]
  );

  // Verify exactly once, when the last digit arrives (never re-run on busy changes).
  const handleChange = useCallback(
    (next: string) => {
      setOtp(next);
      if (next.length > 0) setWrong(false);
      const complete = new RegExp(`^\\d{${otpLength}}$`).test(next);
      if (complete && !busy && !isExpired) void submit(next);
    },
    [busy, isExpired, otpLength, submit]
  );

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        {flow.channel === 'sms'
          ? t('auth.gate.codeSentSms', 'We sent a code to {{phone}}.', {
              phone: destination,
            })
          : t('auth.gate.codeSentEmail', 'We sent a code to {{email}}.', {
              email: destination,
            })}
      </Typography>
      <PinCodeFields
        value={otp}
        onChange={handleChange}
        length={otpLength}
        disabled={busy || isExpired}
        error={(wrong || !!error) && !isExpired}
        focusFirstToken={focusToken}
        autoFocus
        autoCompleteOneTimeCode
      />
      {error && !isExpired && (
        <Alert severity="error" onClose={onClearError} role="alert">
          {error}
        </Alert>
      )}
      {isExpired ? (
        <>
          <Typography variant="body2" color="error" textAlign="center" role="status">
            {t('auth.gate.codeExpiredHint', 'This code has expired.')}
          </Typography>
          <Button
            variant="contained"
            size="large"
            disabled={busy}
            onClick={onResend}
          >
            {t('auth.gate.sendNewCode', 'Send a new code')}
          </Button>
        </>
      ) : (
        <>
          <Button
            variant="contained"
            size="large"
            disabled={busy || otp.length !== otpLength}
            onClick={() => void submit(otp)}
          >
            {t('auth.otp.verify', 'Verify')}
          </Button>
          <Typography variant="body2" color="text.secondary" textAlign="center">
            {t('auth.otp.expiresIn', 'Expires in') + ` ${formatTimerMmSs(expiresMs)}`}
          </Typography>
          <Button variant="text" disabled={busy || resendMs > 0} onClick={onResend}>
            {resendMs > 0
              ? t('auth.gate.resendIn', 'Resend in {{time}}', {
                  time: formatTimerMmSs(resendMs),
                })
              : t('auth.otp.resend', 'Resend code')}
          </Button>
        </>
      )}
      <Button variant="text" disabled={busy} onClick={onBack}>
        {t('auth.otp.backToIdentifier', 'Use a different email or phone')}
      </Button>
    </Stack>
  );
};

export default AuthGateCodeStep;
