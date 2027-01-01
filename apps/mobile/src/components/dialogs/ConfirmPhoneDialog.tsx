import React, { useCallback, useEffect, useRef, useState } from 'react';
import { formatOtpDestination } from '../../utils/otpDestination';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { CountryCode } from 'libphonenumber-js';
import { agentApi } from '../../services/agentApi';
import { useTheme } from '../../contexts/ThemeContext';
import PhoneNumberInput from '../PhoneNumberInput';
import { OtpInput, type OtpInputHandle } from '../OtpInput';
import { GhostButton, OutlineButton, PrimaryButton } from '../common/AppButton';
import { getEnv } from '../../config/auth0';
import { pickDefaultPhoneCountry } from '../../utils/deviceDefaultCountry';
import { nationalDigitsToE164, seedPhoneInputFromE164 } from '../../utils/phoneLoginUsername';
import { maskPhoneE164 } from '../../utils/agentProfileDisplay';
import { formatCountdownMmSs, resendSecondsFromServer, secondsLeft } from '../../utils/otpLock';
import {
  classifyConfirmPhoneError,
  type ConfirmPhoneErrorKind,
} from '../../utils/confirmPhoneErrors';

export interface ConfirmPhoneDialogProps {
  visible: boolean;
  /** Number to confirm (prefilled on the enter step, still editable). */
  initialPhoneE164?: string | null;
  defaultCountry?: string | null;
  /**
   * Offer "Save without confirming" on the enter step. Keeps the old unverified save
   * (`POST /users/me/phone`) so the number still works for contact and payments.
   */
  allowSkip?: boolean;
  /**
   * The account already has a phone that can sign in. The enter step then warns that saving
   * a new number without confirming replaces it.
   */
  replacesSignInPhone?: boolean;
  onDismiss: () => void;
  /** The number was confirmed (or was already verified) and saved as verified. */
  onConfirmed: (phoneE164: string) => void;
  /** The number was saved without confirmation (unverified). */
  onSavedUnverified?: (phoneE164: string) => void;
  /** Replaces the default "save without confirming" hint (e.g. the post-order contact nudge). */
  skipHint?: string;
}

type Step = 'enter' | 'code' | 'success';
type ErrorState = { kind: ConfirmPhoneErrorKind } | null;

const RESEND_FALLBACK_SEC = 60;
const SUCCESS_AUTOCLOSE_MS = 2500;

/**
 * Confirm a phone by code before it is saved (backend #1131):
 * enter number → `verification/start` (texts a code, saves nothing) → code → `verification/confirm`
 * (saves the number as verified, so it can be used to sign in).
 *
 * Code entry reuses the login code screen's pieces: `OtpInput` (autofill, autofocus, red boxes on a
 * wrong code), the server-based resend timer and the gold lock countdown.
 */
export function ConfirmPhoneDialog({
  visible,
  initialPhoneE164,
  defaultCountry,
  allowSkip = true,
  replacesSignInPhone = false,
  onDismiss,
  onConfirmed,
  onSavedUnverified,
  skipHint,
}: ConfirmPhoneDialogProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const { height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const otpLength = getEnv().auth0Config.otpLength;

  const [step, setStep] = useState<Step>('enter');
  const [countryIso, setCountryIso] = useState<CountryCode>(() => pickDefaultPhoneCountry(defaultCountry));
  const [nationalDigits, setNationalDigits] = useState('');
  const [phone, setPhone] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'start' | 'confirm' | 'skip' | null>(null);
  const [error, setError] = useState<ErrorState>(null);
  const [resendUntil, setResendUntil] = useState<number | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [lockUntil, setLockUntil] = useState<number | null>(null);
  const [, setTick] = useState(0);
  const otpRef = useRef<OtpInputHandle>(null);
  const inFlight = useRef(false);
  const lastTriedCode = useRef('');

  // Reset every time the dialog opens.
  useEffect(() => {
    if (!visible) return;
    const seeded = seedPhoneInputFromE164(initialPhoneE164, pickDefaultPhoneCountry(defaultCountry));
    setStep('enter');
    setCountryIso(seeded.countryIso);
    setNationalDigits(seeded.nationalDigits);
    setPhone('');
    setMaskedPhone('');
    setCode('');
    setBusy(null);
    setError(null);
    setResendUntil(null);
    setExpiresAt(null);
    setLockUntil(null);
    inFlight.current = false;
    lastTriedCode.current = '';
  }, [visible, initialPhoneE164, defaultCountry]);

  // One 1 s ticker drives the resend timer, the lock countdown and code expiry.
  const ticking = visible && step === 'code';
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [ticking]);

  const now = Date.now();
  const resendSeconds = secondsLeft(resendUntil, now);
  const lockSeconds = secondsLeft(lockUntil, now);
  const isLocked = lockUntil != null && lockSeconds > 0;
  const lockText = t('auth.otp.lockedCountdown', 'Too many attempts. Try again in {{time}}.', {
    time: formatCountdownMmSs(lockSeconds),
  });
  const codeExpired = expiresAt != null && now >= expiresAt && step === 'code';

  useEffect(() => {
    if (lockUntil != null && lockSeconds <= 0) {
      setLockUntil(null);
      setError(null);
    }
  }, [lockUntil, lockSeconds]);

  const e164 = nationalDigitsToE164(countryIso, nationalDigits);

  const applyError = useCallback((err: unknown, phase: 'start' | 'confirm') => {
    const info = classifyConfirmPhoneError(err, phase);
    if (info.kind === 'locked') {
      const secs = info.retryAfterSeconds ?? 15 * 60;
      setLockUntil(Date.now() + secs * 1000);
      setCode('');
    }
    if (info.kind === 'cooldown' && info.retryAfterSeconds) {
      setResendUntil(Date.now() + info.retryAfterSeconds * 1000);
    }
    if (info.kind === 'rateLimited' && info.retryAfterSeconds) {
      setResendUntil(Date.now() + info.retryAfterSeconds * 1000);
    }
    setError({ kind: info.kind });
    return info;
  }, []);

  const sendCode = useCallback(
    async (target: string, isResend: boolean) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy('start');
      setError(null);
      try {
        const res = await agentApi.users.startPhoneSignInVerification({ phoneNumber: target });
        if (res.alreadyVerified) {
          setPhone(target);
          setStep('success');
          onConfirmed(target);
          return;
        }
        setPhone(target);
        setMaskedPhone(res.maskedPhone || maskPhoneE164(target));
        setCode('');
        lastTriedCode.current = '';
        const wait = resendSecondsFromServer(res.resendAvailableAt, RESEND_FALLBACK_SEC);
        setResendUntil(Date.now() + wait * 1000);
        const exp = res.codeExpiresAt ? Date.parse(res.codeExpiresAt) : NaN;
        setExpiresAt(Number.isFinite(exp) ? exp : null);
        setStep('code');
        if (isResend) requestAnimationFrame(() => otpRef.current?.focus());
      } catch (err) {
        const info = applyError(err, 'start');
        // A resend refused by the cooldown still means a code is on its way.
        if (isResend && info.kind === 'cooldown') setError(null);
      } finally {
        inFlight.current = false;
        setBusy(null);
      }
    },
    [applyError, onConfirmed, onDismiss, onSavedUnverified]
  );

  const onSendFromEnter = () => {
    if (!e164) {
      setError({ kind: 'invalidPhone' });
      return;
    }
    void sendCode(e164, false);
  };

  const confirmCode = useCallback(
    async (value: string) => {
      if (inFlight.current || isLocked) return;
      inFlight.current = true;
      setBusy('confirm');
      setError(null);
      try {
        const res = await agentApi.users.confirmPhoneSignInVerification({ phoneNumber: phone, code: value });
        if (!res.success) throw new Error('confirm failed');
        setStep('success');
        onConfirmed(phone);
      } catch (err) {
        const info = applyError(err, 'confirm');
        // Let the user retry the same digits after a network or server error.
        if (info.kind !== 'wrongCode') lastTriedCode.current = '';
        if (info.kind === 'wrongCode') {
          setCode('');
          requestAnimationFrame(() => otpRef.current?.focus());
        }
      } finally {
        inFlight.current = false;
        setBusy(null);
      }
    },
    [applyError, isLocked, onConfirmed, phone]
  );

  // Same as the login code screen: check the code as soon as every box is filled.
  useEffect(() => {
    if (step !== 'code' || code.length !== otpLength || codeExpired || isLocked) return;
    if (lastTriedCode.current === code) return;
    lastTriedCode.current = code;
    void confirmCode(code);
  }, [code, codeExpired, confirmCode, isLocked, otpLength, step]);

  const saveWithoutConfirming = async () => {
    if (!e164 || inFlight.current) return;
    inFlight.current = true;
    setBusy('skip');
    setError(null);
    try {
      const res = await agentApi.users.setMyPhone({ phoneNumber: e164 });
      if (!res.success) {
        const taken = (res.error || res.message || '').toLowerCase().includes('taken') ||
          (res.error || res.message || '').toLowerCase().includes('already in use');
        setError({ kind: taken ? 'taken' : 'generic' });
        return;
      }
      onSavedUnverified?.(e164);
      onDismiss();
    } catch (err) {
      applyError(err, 'start');
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };

  // Close by itself shortly after success.
  useEffect(() => {
    if (step !== 'success' || !visible) return;
    const id = setTimeout(onDismiss, SUCCESS_AUTOCLOSE_MS);
    return () => clearTimeout(id);
  }, [onDismiss, step, visible]);

  const errorText = (() => {
    if (!error) return null;
    switch (error.kind) {
      case 'taken':
        return t('confirmPhone.errorTaken', 'This number is already used by another account. Use a different number.');
      case 'phoneLocked':
        return t('confirmPhone.errorPhoneLocked', 'Your current phone number is confirmed and can’t be changed here.');
      case 'invalidPhone':
        return t('nudge.contact.phoneInvalid', 'Please enter a valid phone number.');
      case 'wrongCode':
        return t('auth.otp.wrongCode', 'That code isn’t right. Try again.');
      case 'expired':
        return t('confirmPhone.errorExpired', 'This code has expired. Send a new code.');
      case 'cooldown':
        return t('confirmPhone.errorCooldown', 'Please wait a moment before asking for another code.');
      case 'rateLimited':
        return t('confirmPhone.errorRateLimited', 'Too many codes requested. Try again later.');
      case 'network':
        return t('auth.errors.network', 'Connection problem. Check your network and try again.');
      case 'locked':
        return null; // shown in the lock notice
      default:
        return step === 'enter'
          ? t('confirmPhone.errorSend', 'We couldn’t send the code. Try again.')
          : t('confirmPhone.errorGeneric', 'Something went wrong. Try again.');
    }
  })();

  const showExpired = step === 'code' && (codeExpired || error?.kind === 'expired') && !isLocked;
  const working = busy != null;
  const canClose = busy !== 'confirm';

  const title =
    step === 'success'
      ? t('confirmPhone.successTitle', 'Phone number confirmed')
      : step === 'code'
        ? t('auth.otp.title', 'Enter verification code')
        : t('confirmPhone.title', 'Confirm your phone number');

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={canClose ? onDismiss : undefined}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={styles.scrim}
          onPress={canClose ? onDismiss : undefined}
          accessibilityRole="button"
          accessibilityLabel={t('common.close', 'Close')}
        >
          <Pressable
            style={[
              styles.sheet,
              shadows.md ?? {},
              {
                backgroundColor: colors.surface,
                borderRadius: borderRadius.xl ?? 20,
                paddingBottom: Math.max(insets.bottom, spacing.md),
                maxHeight: screenHeight * 0.9,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.titleRow}>
              <MaterialCommunityIcons
                name={step === 'success' ? 'check-circle' : step === 'code' ? 'message-text-outline' : 'phone-outline'}
                size={28}
                color={step === 'success' ? colors.success.main : colors.primary.main}
              />
              <Text
                variant="titleLarge"
                accessibilityRole="header"
                style={{ flex: 1, marginLeft: 12, color: colors.text.primary }}
              >
                {title}
              </Text>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}
            >
              {step === 'enter' ? (
                <>
                  <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginBottom: 12 }}>
                    {t(
                      'confirmPhone.enterBody',
                      'We’ll text you a code to confirm this number. Once confirmed, you can use it to sign in.'
                    )}
                  </Text>
                  <PhoneNumberInput
                    countryIso={countryIso}
                    nationalDigits={nationalDigits}
                    onCountryIsoChange={(iso) => {
                      setCountryIso(iso);
                      setError(null);
                    }}
                    onNationalDigitsChange={(digits) => {
                      setNationalDigits(digits);
                      setError(null);
                    }}
                    hasError={
                      (nationalDigits.length > 0 && !e164) ||
                      error?.kind === 'invalidPhone' ||
                      error?.kind === 'taken'
                    }
                    disabled={working}
                  />
                  {isLocked ? (
                    <LockNotice text={lockText} colors={colors} />
                  ) : errorText ? (
                    <ErrorLine text={errorText} color={colors.error.main} />
                  ) : null}
                  {allowSkip ? (
                    <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 12 }}>
                      {skipHint
                        ? skipHint
                        : replacesSignInPhone
                        ? t(
                            'confirmPhone.skipHintReplace',
                            'If you save without confirming, this number won’t be used to sign in, and your current number will stop working for sign-in.'
                          )
                        : t(
                            'confirmPhone.skipHint',
                            'You can also save it without confirming. It will still work for orders and payments, but not to sign in.'
                          )}
                    </Text>
                  ) : null}
                </>
              ) : null}

              {step === 'code' ? (
                <>
                  <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginBottom: 4 }}>
                    {t('auth.otp.subtitle', 'We sent a code to {{phone}}.', {
                      phone: formatOtpDestination(phone || maskedPhone),
                    })}
                  </Text>
                  <Text variant="bodySmall" style={{ color: colors.text.secondary, marginBottom: 16 }}>
                    {t('confirmPhone.codeHint', 'This number is saved only after you enter the code.')}
                  </Text>

                  {isLocked ? <LockNotice text={lockText} colors={colors} /> : null}

                  <OtpInput
                    ref={otpRef}
                    value={code}
                    onChange={(next) => {
                      if (next.length < otpLength && error?.kind === 'wrongCode') setError(null);
                      setCode(next);
                    }}
                    length={otpLength}
                    disabled={working || isLocked || showExpired}
                    hasError={(!!error && !isLocked) || showExpired}
                    autoFocus
                  />

                  {busy === 'confirm' ? (
                    <View style={styles.verifyingRow}>
                      <ActivityIndicator size="small" color={colors.primary.main} />
                      <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
                        {t('auth.otp.verifying', 'Verifying your code…')}
                      </Text>
                    </View>
                  ) : null}

                  {showExpired ? (
                    <ErrorLine
                      text={t('confirmPhone.errorExpired', 'This code has expired. Send a new code.')}
                      color={colors.error.main}
                    />
                  ) : errorText ? (
                    <ErrorLine text={errorText} color={colors.error.main} />
                  ) : null}

                  {!isLocked && busy !== 'confirm' ? (
                    <PrimaryButton
                      label={t('auth.otp.verify', 'Verify')}
                      onPress={() => void confirmCode(code)}
                      disabled={
                        code.length !== otpLength || working || showExpired
                      }
                      fullWidth
                      style={{ marginTop: 16 }}
                    />
                  ) : null}

                  {!isLocked ? (
                    <Text
                      variant="bodySmall"
                      style={{ textAlign: 'center', color: colors.text.secondary, marginTop: 12 }}
                    >
                      {t('auth.otp.deliveryHint', 'SMS can take up to a minute to arrive.')}
                    </Text>
                  ) : null}
                </>
              ) : null}

              {step === 'success' ? (
                <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
                  {t('confirmPhone.successBody', 'You can now use {{phone}} to sign in.', {
                    phone: maskedPhone || maskPhoneE164(phone),
                  })}
                </Text>
              ) : null}
            </ScrollView>

            <View style={[styles.actions, { paddingHorizontal: spacing.lg, gap: spacing.sm }]}>
              {step === 'enter' ? (
                <>
                  <PrimaryButton
                    label={t('confirmPhone.sendCode', 'Send code')}
                    onPress={onSendFromEnter}
                    loading={busy === 'start'}
                    disabled={working || !e164}
                    fullWidth
                  />
                  {allowSkip ? (
                    <OutlineButton
                      label={t('confirmPhone.saveWithoutConfirming', 'Save without confirming')}
                      onPress={() => void saveWithoutConfirming()}
                      loading={busy === 'skip'}
                      disabled={working || !e164}
                      fullWidth
                    />
                  ) : null}
                  <GhostButton label={t('common.cancel', 'Cancel')} onPress={onDismiss} disabled={working} fullWidth />
                </>
              ) : null}

              {step === 'code' && !isLocked ? (
                showExpired ? (
                  <PrimaryButton
                    label={t('confirmPhone.sendNewCode', 'Send a new code')}
                    onPress={() => void sendCode(phone, true)}
                    loading={busy === 'start'}
                    disabled={working}
                    fullWidth
                  />
                ) : (
                  <GhostButton
                    label={
                      resendSeconds > 0
                        ? t('auth.otp.resendIn', 'Resend in {{time}}', { time: formatCountdownMmSs(resendSeconds) })
                        : t('auth.otp.resend', 'Resend code')
                    }
                    onPress={() => void sendCode(phone, true)}
                    disabled={working || resendSeconds > 0}
                    fullWidth
                  />
                )
              ) : null}
              {step === 'code' ? (
                <>
                  <GhostButton
                    label={t('auth.otp.changeNumber', 'Use a different number')}
                    onPress={() => {
                      setStep('enter');
                      setError(null);
                      setCode('');
                    }}
                    disabled={busy === 'confirm'}
                    fullWidth
                  />
                </>
              ) : null}

              {step === 'success' ? (
                <PrimaryButton label={t('common.done', 'Done')} onPress={onDismiss} fullWidth />
              ) : null}
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function LockNotice({ text, colors }: { text: string; colors: ReturnType<typeof useTheme>['colors'] }) {
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.lockBox, { backgroundColor: colors.accent.tint, borderLeftColor: colors.accent.main }]}
    >
      <Text variant="bodyMedium" style={{ color: colors.accent.text, fontWeight: '600' }}>
        {text}
      </Text>
    </View>
  );
}

function ErrorLine({ text, color }: { text: string; color: string }) {
  return (
    <Text
      variant="bodyMedium"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{ color, textAlign: 'center', marginTop: 12 }}
    >
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  sheet: { overflow: 'hidden' },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 8,
  },
  lockBox: { borderLeftWidth: 4, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14, marginTop: 12, marginBottom: 16 },
  verifyingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 16 },
  actions: { paddingTop: 8 },
});
