import { useCallback, useEffect, useRef, useState } from 'react';
import { formatOtpDestination } from '../../utils/otpDestination';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { ActivityIndicator, Text } from 'react-native-paper';
import { OtpInput, type OtpInputHandle } from '../../components/OtpInput';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { GhostButton, PrimaryButton } from '../../components/common/AppButton';
import { getEnv } from '../../config/auth0';
import {
  startLoginOtpEmail,
  startLoginOtpSms,
  type LoginOtpChannel,
} from '../../services/rendasuaLoginOtpService';
import { resendSignupOtp } from '../../services/rendasuaSignupOtpService';
import { maskEmail, maskPhoneE164 } from '../../utils/agentProfileDisplay';
import { getAuthFlowErrorKey } from '../../utils/authErrorI18nKey';
import {
  formatCountdownMmSs,
  lockUntilFromError,
  resendSecondsFromServer,
  secondsLeft,
} from '../../utils/otpLock';
import type { OtpVerificationScreenProps } from '../../navigation/types';
import {
  keyboardAwareScrollProps,
  useKeyboardVerticalOffset,
} from '../../hooks/useKeyboardVerticalOffset';
import { STORAGE_KEYS } from '../../constants/storageKeys';
import StorageService from '../../services/storage/StorageService';
import { clearSignupDraft } from '../../components/signup/wizard/useSignupDraft';
import { clearFtueSignupPrefill } from '../../utils/ftueSignupPrefill';
import { trackSignupCompleted } from '../../utils/ftueAnalytics';

const RESEND_COOLDOWN_SEC = 120;

function OtpVerificationScreen() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const scrollBottomPad = tabBarHeight + spacing.lg;
  const keyboardVerticalOffset = useKeyboardVerticalOffset(12);
  const { auth } = useStore();
  const navigation = useNavigation<OtpVerificationScreenProps['navigation']>();
  const route = useRoute<OtpVerificationScreenProps['route']>();
  const params = route.params;
  const isSignup = params.flow === 'signup';
  const otpLength = getEnv().auth0Config.otpLength;

  const [deliveryChannel, setDeliveryChannel] = useState<LoginOtpChannel>(
    params.channel === 'phone' ? 'sms' : 'email'
  );
  const [availableChannels, setAvailableChannels] = useState<LoginOtpChannel[]>(
    () => {
      if (params.availableChannels?.length) return params.availableChannels;
      const channels: LoginOtpChannel[] = [];
      if (params.email) channels.push('email');
      if (params.phoneE164) channels.push('sms');
      return channels.length ? channels : [params.channel === 'phone' ? 'sms' : 'email'];
    }
  );
  const [maskedEmail, setMaskedEmail] = useState(
    params.maskedEmail || (params.email ? maskEmail(params.email) : '')
  );
  const [maskedPhone, setMaskedPhone] = useState(
    params.maskedPhone || (params.phoneE164 ? maskPhoneE164(params.phoneE164) : '')
  );

  const [otp, setOtp] = useState('');
  const [resendSeconds, setResendSeconds] = useState(() =>
    resendSecondsFromServer(params.resendAvailableAt, RESEND_COOLDOWN_SEC)
  );
  const [lockUntil, setLockUntil] = useState<number | null>(null);
  const [lockSeconds, setLockSeconds] = useState(0);
  const otpInputRef = useRef<OtpInputHandle>(null);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const id = setInterval(() => setResendSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [resendSeconds]);

  // Timed lock from the server ("… Try again in N minute(s)."): count it down and
  // keep the boxes and Resend off until it ends.
  const rawError = auth.error ?? resendError;
  useEffect(() => {
    const until = lockUntilFromError(rawError);
    if (until != null) {
      setLockUntil(until);
      setOtp('');
    }
  }, [rawError]);

  useEffect(() => {
    if (lockUntil == null) return;
    const tick = () => {
      const left = secondsLeft(lockUntil);
      setLockSeconds(left);
      if (left <= 0) {
        setLockUntil(null);
        auth.clearError();
        setResendError(null);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [auth, lockUntil]);

  const isLocked = lockUntil != null && lockSeconds > 0;

  const handleOtpChange = useCallback(
    (next: string) => {
      if (next.length > 0 && (auth.error || resendError)) {
        auth.clearError();
        setResendError(null);
      }
      setOtp(next);
    },
    [auth, resendError]
  );

  const runVerify = useCallback(
    async (code: string) => {
      if (verifyingRef.current) return;
      verifyingRef.current = true;
      auth.clearError();
      setResendError(null);

      if (isSignup) {
        const attemptId = params.attemptId;
        if (!attemptId) {
          setResendError('auth.signupFlow.attemptMissing');
          setOtp('');
          verifyingRef.current = false;
          return;
        }
        const result = await auth.completeSignupWithOtp(attemptId, code);
        if (result.ok) {
          auth.setSignupWelcomePending();
          trackSignupCompleted({
            source: params.signupSource ?? 'organic',
            persona: auth.signupWelcomePersona,
          });
          await clearSignupDraft();
          void clearFtueSignupPrefill();
          void StorageService.remove(STORAGE_KEYS.pendingSignupAttemptId);
          return;
        }
        setOtp('');
        verifyingRef.current = false;
        return;
      }

      const ok = params.phoneE164
        ? await auth.loginWithPasswordlessOtp(
            params.phoneE164,
            code,
            deliveryChannel
          )
        : params.email
          ? await auth.loginWithPasswordlessEmailOtp(
              params.email,
              code,
              deliveryChannel
            )
          : false;
      if (!ok) {
        setOtp('');
        verifyingRef.current = false;
      }
    },
    [auth, deliveryChannel, isSignup, params]
  );

  useEffect(() => {
    if (otp.length !== otpLength) return;
    void runVerify(otp);
  }, [otp, otpLength, runVerify]);

  const handleResend = async (nextChannel?: LoginOtpChannel) => {
    const switching = !!nextChannel && nextChannel !== deliveryChannel;
    if ((!switching && resendSeconds > 0) || resendBusy || isLocked) return;
    setResendBusy(true);
    setResendError(null);
    auth.clearError();

    if (isSignup) {
      const attemptId = params.attemptId;
      if (!attemptId) {
        setResendBusy(false);
        setResendError('auth.signupFlow.attemptMissing');
        return;
      }
      const r = await resendSignupOtp(attemptId, nextChannel);
      setResendBusy(false);
      if (r.ok) {
        if (r.channel) setDeliveryChannel(r.channel);
        if (r.availableChannels?.length) setAvailableChannels(r.availableChannels);
        if (r.maskedEmail) setMaskedEmail(r.maskedEmail);
        if (r.maskedPhone) setMaskedPhone(r.maskedPhone);
        setResendSeconds(resendSecondsFromServer(r.resendAvailableAt, RESEND_COOLDOWN_SEC));
        setOtp('');
      } else {
        setResendError(r.error);
      }
      return;
    }

    const channel = nextChannel || deliveryChannel;
    const r = params.phoneE164
      ? await startLoginOtpSms(params.phoneE164, channel)
      : params.email
        ? await startLoginOtpEmail(params.email, channel)
        : { ok: false as const, error: 'Missing contact' };
    setResendBusy(false);
    if (r.ok) {
      if (r.result?.channel) setDeliveryChannel(r.result.channel);
      else setDeliveryChannel(channel);
      if (r.result?.availableChannels?.length) {
        setAvailableChannels(r.result.availableChannels);
      }
      if (r.result?.maskedEmail) setMaskedEmail(r.result.maskedEmail);
      if (r.result?.maskedPhone) setMaskedPhone(r.result.maskedPhone);
      setResendSeconds(
        resendSecondsFromServer(r.result?.resendAvailableAt, RESEND_COOLDOWN_SEC)
      );
      setOtp('');
    } else {
      setResendError(r.error);
    }
  };

  const displayError = auth.error
    ? t(getAuthFlowErrorKey(auth.error))
    : resendError
      ? resendError.startsWith('auth.')
        ? t(
            resendError,
            'Verification session expired. Please start signup again.'
          )
        : t(getAuthFlowErrorKey(resendError))
      : null;

  const isPhone = deliveryChannel === 'sms';
  const masked = isPhone
    ? formatOtpDestination(params.phoneE164 || maskedPhone)
    : params.email || maskedEmail;
  const subtitleKey = isPhone ? 'auth.otp.subtitle' : 'auth.otp.subtitleEmail';
  const subtitleParams = isPhone ? { phone: masked } : { email: masked };
  const alternateChannel = availableChannels.find((c) => c !== deliveryChannel);
  const isVerifying = auth.isLoading && otp.length === otpLength;
  const wrongCode =
    !isLocked && !!auth.error && getAuthFlowErrorKey(auth.error) === 'auth.errors.invalidOtp';

  // After a wrong code the boxes are cleared; put the cursor back in the first one.
  useEffect(() => {
    if (!wrongCode || auth.isLoading) return;
    const id = setTimeout(() => otpInputRef.current?.focus(), 50);
    return () => clearTimeout(id);
  }, [auth.isLoading, wrongCode]);

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.pageBackground }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      <ScrollView
        {...keyboardAwareScrollProps}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: scrollBottomPad, paddingTop: Math.max(48, insets.top + 16) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text variant="headlineSmall" style={[styles.title, { color: colors.text.primary }]}>
          {t('auth.otp.title')}
        </Text>
        <Text variant="bodyMedium" style={[styles.subtitle, { color: colors.text.secondary }]}>
          {t(subtitleKey, subtitleParams)}
        </Text>

        <View style={styles.otpWrap}>
          {isLocked ? (
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={[
                styles.lockBox,
                {
                  backgroundColor: colors.accent.tint,
                  borderLeftColor: colors.accent.main,
                  borderRadius: 10,
                },
              ]}
            >
              <Text variant="bodyMedium" style={{ color: colors.accent.text, fontWeight: '600' }}>
                {t('auth.otp.lockedCountdown', 'Too many attempts. Try again in {{time}}.', {
                  time: formatCountdownMmSs(lockSeconds),
                })}
              </Text>
            </View>
          ) : null}
          <OtpInput
            ref={otpInputRef}
            length={otpLength}
            value={otp}
            onChange={handleOtpChange}
            disabled={auth.isLoading || isLocked}
            hasError={
              wrongCode || (!!displayError && !isVerifying && !isLocked)
            }
            autoFocus
          />
          {displayError && !isVerifying && !isLocked ? (
            <Text
              variant="bodyMedium"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={[styles.inlineError, { color: colors.error.main }]}
            >
              {wrongCode ? t('auth.otp.wrongCode', 'That code isn’t right. Try again.') : displayError}
            </Text>
          ) : null}
        </View>

        {!isLocked && !isVerifying ? (
          <PrimaryButton
            label={t('auth.otp.verify', 'Verify')}
            onPress={() => void runVerify(otp)}
            disabled={otp.length !== otpLength || auth.isLoading || resendBusy}
            fullWidth
            style={{ marginBottom: 16 }}
          />
        ) : null}

        {isVerifying ? (
          <View style={styles.verifyingRow}>
            <ActivityIndicator size="small" color={colors.primary.main} />
            <Text variant="bodyMedium" style={[styles.verifyingText, { color: colors.text.secondary }]}>
              {t('auth.otp.verifying', 'Verifying your code…')}
            </Text>
          </View>
        ) : null}

        {!isVerifying ? (
          <>
            {isPhone && !isLocked ? (
              <Text variant="bodySmall" style={[styles.deliveryHint, { color: colors.text.secondary }]}>
                {t('auth.otp.deliveryHint', 'SMS can take up to a minute to arrive.')}
              </Text>
            ) : null}

            {!isLocked ? (
              <>
            <GhostButton
              label={
                resendSeconds > 0
                  ? t('auth.otp.resendIn', 'Resend in {{time}}', {
                      time: formatCountdownMmSs(resendSeconds),
                    })
                  : t('auth.otp.resend')
              }
              onPress={() => void handleResend()}
              disabled={resendSeconds > 0 || resendBusy || auth.isLoading || isLocked}
              fullWidth
              style={styles.resendButton}
            />

            {alternateChannel ? (
              <GhostButton
                label={
                  alternateChannel === 'email'
                    ? t('auth.otp.sendToEmailInstead', 'Send code to email instead')
                    : t('auth.otp.sendToPhoneInstead', 'Send code to phone instead')
                }
                onPress={() => void handleResend(alternateChannel)}
                disabled={resendBusy || auth.isLoading || isLocked}
                fullWidth
                style={styles.resendButton}
              />
            ) : null}

              </>
            ) : null}

            <GhostButton
              label={t('auth.otp.changeContact', 'Use a different email or phone')}
              onPress={() => navigation.goBack()}
              disabled={auth.isLoading}
              fullWidth
            />
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
    paddingTop: 48,
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
  },
  title: { marginBottom: 12, textAlign: 'center', fontWeight: '800' },
  subtitle: { textAlign: 'center', marginBottom: 32 },
  otpWrap: { marginBottom: 20 },
  verifyingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 16,
  },
  verifyingText: {},
  inlineError: { textAlign: 'center', marginTop: 12 },
  lockBox: { borderLeftWidth: 4, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 16 },
  deliveryHint: { textAlign: 'center', marginBottom: 8 },
  resendButton: { marginBottom: 4 },
});

export default observer(OtpVerificationScreen);
