import React, { useCallback, useEffect, useRef, useState } from 'react';
import { formatOtpDestination } from '../../utils/otpDestination';
import { View, StyleSheet } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Modal, Portal, Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTwilioVerify } from '../../hooks/useTwilioVerify';
import { useTheme } from '../../contexts/ThemeContext';
import { OtpInput } from '../OtpInput';
import { NoticeBanner } from '../common/NoticeBanner';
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
  visible: boolean;
  phoneNumber: string;
  onDismiss: () => void;
  onVerified: () => void;
}

type VerificationStep = 'confirm' | 'code-entry' | 'success';
type WaitReason = 'resend' | 'limit';

const RESEND_SECONDS = 60;

export function PhoneVerificationDialog({
  visible,
  phoneNumber,
  onDismiss,
  onVerified,
}: PhoneVerificationDialogProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { startVerification, verifyCode, loading, error, reset } = useTwilioVerify();
  const [step, setStep] = useState<VerificationStep>('confirm');
  const [code, setCode] = useState('');
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [waitReason, setWaitReason] = useState<WaitReason>('resend');
  const [usedChannel, setUsedChannel] = useState<PhoneVerifyChannel | null>(null);
  const [fallbackUsed, setFallbackUsed] = useState(false);
  const [invalidCode, setInvalidCode] = useState(false);
  // One tap = one request: ignore taps while a send is in flight (state updates are async).
  const sendingRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      setStep('confirm');
      setCode('');
      setWaitSeconds(0);
      setUsedChannel(null);
      setFallbackUsed(false);
      setInvalidCode(false);
      sendingRef.current = false;
      reset();
    }
  }, [visible, reset]);

  useEffect(() => {
    if (waitSeconds > 0) {
      const timer = setTimeout(() => setWaitSeconds((s) => s - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [waitSeconds]);

  const applyError = useCallback((err: PhoneVerifyError | null) => {
    if (err && isPhoneVerifyCooldownCode(err.code) && err.retryAfterSeconds) {
      setWaitReason('limit');
      setWaitSeconds(err.retryAfterSeconds);
    }
  }, []);

  const send = useCallback(
    async (channel: PhoneVerifyChannel, isResend: boolean) => {
      if (sendingRef.current || waitSeconds > 0) return;
      sendingRef.current = true;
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
        // The hook already stored the parsed error; start the cooldown from it.
        applyError(parsePhoneVerifyError(err));
      } finally {
        sendingRef.current = false;
      }
    },
    [applyError, phoneNumber, startVerification, waitSeconds]
  );

  const handleSendCode = () => void send('whatsapp', false);
  const handleResend = () => void send(resendChannel(usedChannel), true);
  const handleSendSms = () => void send('sms', true);

  const handleVerifyCode = async (submittedCode: string = code) => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setInvalidCode(false);
    try {
      const result = await verifyCode(phoneNumber, submittedCode);
      if (result.valid) {
        setStep('success');
        setTimeout(() => {
          onVerified();
          onDismiss();
        }, 1500);
      } else {
        setInvalidCode(true);
      }
    } catch (err) {
      applyError(parsePhoneVerifyError(err));
    } finally {
      sendingRef.current = false;
    }
  };

  const errorText = error
    ? (() => {
        const info = phoneVerifyErrorText(error.code);
        return t(info.key, info.fallback);
      })()
    : invalidCode
      ? t('profile.phoneVerifyInvalidCode', 'Invalid or expired code. Please try again.')
      : null;

  const onWhatsApp = usedChannel === 'whatsapp';
  const sentKey = onWhatsApp ? 'profile.phoneVerifySentWhatsApp' : 'profile.phoneVerifySentSms';
  const sentDefault = onWhatsApp
    ? 'We sent a code on WhatsApp to {{phone}}.'
    : 'We sent a code by text message to {{phone}}.';
  const tryAgainLabel = t('profile.phoneVerifyTryAgainIn', 'Try again in {{time}}', {
    time: formatCountdown(waitSeconds),
  });

  return (
    <Portal>
      <Modal
        visible={visible}
        onDismiss={onDismiss}
        contentContainerStyle={styles.container}
      >
        <View style={[styles.content, { backgroundColor: colors.surfaceModal }]}>
          <Text variant="headlineSmall" style={[styles.title, { color: colors.text.primary }]}>
            {t('profile.phoneVerifyDialogTitle', 'Verify your phone number')}
          </Text>

          {errorText ? (
            <NoticeBanner tone="error" message={errorText} style={styles.error} />
          ) : null}

          {step === 'confirm' && (
            <View style={styles.section}>
              <Text variant="bodyMedium" style={[styles.message, { color: colors.text.secondary }]}>
                {t(
                  'profile.phoneVerifyConfirmMessage',
                  'We will send a verification code by WhatsApp, or by text message if WhatsApp isn’t available, to:'
                )}
              </Text>
              <Text
                variant="bodyLarge"
                style={[styles.phoneNumber, { color: colors.text.primary }]}
              >
                {formatOtpDestination(phoneNumber)}
              </Text>
            </View>
          )}

          {step === 'code-entry' && (
            <View style={styles.section}>
              <View style={styles.sentRow}>
                <MaterialCommunityIcons
                  name={onWhatsApp ? 'whatsapp' : 'message-text-outline'}
                  size={20}
                  color={onWhatsApp ? colors.success.main : colors.primary.main}
                />
                <Text
                  variant="bodyMedium"
                  style={[styles.sentText, { color: colors.text.primary }]}
                >
                  {t(sentKey, sentDefault, {
                    phone: formatOtpDestination(phoneNumber),
                  })}
                </Text>
              </View>
              {fallbackUsed ? (
                <Text variant="bodySmall" style={[styles.fallbackNote, { color: colors.text.secondary }]}>
                  {t(
                    'profile.phoneVerifySentSmsFallback',
                    'WhatsApp isn’t available for this number, so we sent a text message instead.'
                  )}
                </Text>
              ) : null}
              <Text
                variant="bodyMedium"
                style={[styles.message, { color: colors.text.secondary }]}
              >
                {t('profile.phoneVerifyEnterCode', 'Enter the 4-digit code.')}
              </Text>
              <View style={styles.otpContainer}>
                <OtpInput
                  value={code}
                  onChange={(next) => {
                    setCode(next);
                    setInvalidCode(false);
                  }}
                  onComplete={(next) => void handleVerifyCode(next)}
                  length={4}
                  disabled={loading}
                  hasError={!!errorText}
                  autoFocus
                />
              </View>
              <Button
                mode="text"
                onPress={handleResend}
                disabled={waitSeconds > 0 || loading}
                style={styles.resendButton}
              >
                {waitSeconds > 0
                  ? waitReason === 'limit'
                    ? tryAgainLabel
                    : t('profile.phoneVerifyResendIn', 'Resend in {{seconds}}s', {
                        seconds: waitSeconds,
                      })
                  : t('profile.phoneVerifyResend', 'Resend code')}
              </Button>
              {onWhatsApp ? (
                <Button
                  mode="text"
                  onPress={handleSendSms}
                  disabled={waitSeconds > 0 || loading}
                  style={styles.resendButton}
                >
                  {t('profile.phoneVerifySwitchToSms', 'Send by text message instead')}
                </Button>
              ) : null}
            </View>
          )}

          {step === 'success' && (
            <View style={styles.section}>
              <Text variant="bodyMedium" style={[styles.successMessage, { color: colors.success.dark }]}>
                {t('profile.phoneVerifySuccess', 'Phone number verified successfully')}
              </Text>
            </View>
          )}

          <View style={styles.actions}>
            <Button
              mode="outlined"
              onPress={onDismiss}
              disabled={loading || step === 'success'}
              style={styles.button}
            >
              {step === 'success' ? t('common.close', 'Close') : t('common.cancel', 'Cancel')}
            </Button>
            {step === 'confirm' && (
              <Button
                mode="contained"
                onPress={handleSendCode}
                disabled={loading || waitSeconds > 0}
                loading={loading}
                style={styles.button}
              >
                {waitSeconds > 0
                  ? tryAgainLabel
                  : t('profile.phoneVerifySendCode', 'Send verification code')}
              </Button>
            )}
            {step === 'code-entry' && (
              <Button
                mode="contained"
                onPress={() => void handleVerifyCode()}
                disabled={code.length !== 4 || loading}
                loading={loading}
                style={styles.button}
              >
                {t('profile.phoneVerifySubmit', 'Verify')}
              </Button>
            )}
          </View>
        </View>
      </Modal>
    </Portal>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'flex-end',
    margin: 0,
  },
  content: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 24,
    paddingBottom: 32,
  },
  title: {
    marginBottom: 16,
    fontWeight: '600',
  },
  section: {
    marginVertical: 16,
  },
  message: {
    marginBottom: 12,
  },
  sentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  sentText: {
    flex: 1,
    fontWeight: '600',
  },
  fallbackNote: {
    marginBottom: 10,
  },
  phoneNumber: {
    fontWeight: '600',
    marginBottom: 16,
  },
  otpContainer: {
    marginVertical: 20,
  },
  resendButton: {
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  error: {
    marginBottom: 12,
  },
  successMessage: {
    fontWeight: '500',
  },
  // Primary action on top, full width: long FR labels ("Envoyer le code de vérification",
  // "Réessayez dans 9:59") no longer truncate beside Cancel.
  actions: {
    flexDirection: 'column-reverse',
    gap: 10,
    marginTop: 24,
  },
  button: {
    alignSelf: 'stretch',
  },
});
