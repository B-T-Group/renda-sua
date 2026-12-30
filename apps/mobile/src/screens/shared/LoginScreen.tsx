import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInput as RNTextInput,
  View,
} from 'react-native';
import type { CountryCode } from 'libphonenumber-js';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Text, TextInput } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { AppButton, GhostButton } from '../../components/common/AppButton';
import { AuthSettingsMenu } from '../../components/auth/AuthSettingsMenu';
import { NoticeBanner } from '../../components/common/NoticeBanner';
import Logo from '../../components/Logo';
import PhoneNumberInput from '../../components/PhoneNumberInput';
import { getDeviceDefaultCountryCode } from '../../utils/deviceDefaultCountry';
import { getDefaultLoginMethod, type LoginIdentifierMode } from '../../utils/authDefaults';
import { nationalDigitsToE164, seedPhoneInputFromE164 } from '../../utils/phoneLoginUsername';
import type { LoginScreenProps } from '../../navigation/types';
import { getAuthFlowErrorKey } from '../../utils/authErrorI18nKey';
import {
  keyboardAwareScrollProps,
  useKeyboardVerticalOffset,
} from '../../hooks/useKeyboardVerticalOffset';
import {
  fetchLoginOtpOptions,
  type LoginOtpChannel,
  type LoginOtpOptions,
} from '../../services/rendasuaLoginOtpService';
import { MobileSocialAuthButtons } from '../../components/auth/MobileSocialAuthButtons';
import { MobileOtpChannelPicker } from '../../components/auth/MobileOtpChannelPicker';

type EmailSignInMode = 'password' | 'otp';
type LoginStep = 'identifier' | 'channel';

function LoginScreen({ navigation, route }: LoginScreenProps) {
  const { t } = useTranslation();
  const { colors, typography, borderRadius, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const scrollBottomPad = tabBarHeight + spacing.lg;
  const keyboardVerticalOffset = useKeyboardVerticalOffset(12);
  const { auth, savedAccounts } = useStore();
  const [loginMethod, setLoginMethod] = useState<LoginIdentifierMode>(
    () => getDefaultLoginMethod(getDeviceDefaultCountryCode())
  );
  const [emailSignInMode, setEmailSignInMode] = useState<EmailSignInMode>('otp');
  const [email, setEmail] = useState('');
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>(() => getDeviceDefaultCountryCode());
  const [phoneNationalDigits, setPhoneNationalDigits] = useState('');
  const [password, setPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loginStep, setLoginStep] = useState<LoginStep>('identifier');
  const [pendingContact, setPendingContact] = useState<{
    email?: string;
    phoneE164?: string;
  } | null>(null);
  const [channelOptions, setChannelOptions] = useState<LoginOtpOptions | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<LoginOtpChannel>('email');
  const passwordRef = useRef<RNTextInput>(null);

  const clearErrors = useCallback(() => {
    setValidationError(null);
    if (auth.error) auth.clearError();
  }, [auth]);

  const handleEmailChange = useCallback(
    (text: string) => {
      setEmail(text);
      clearErrors();
    },
    [clearErrors]
  );

  const handlePasswordChange = useCallback(
    (text: string) => {
      setPassword(text);
      clearErrors();
    },
    [clearErrors]
  );

  const switchToEmail = useCallback(() => {
    setLoginMethod('email');
    setEmailSignInMode('otp');
    setValidationError(null);
    setLoginStep('identifier');
    setPendingContact(null);
    setChannelOptions(null);
    auth.clearError();
  }, [auth]);

  const switchToPhone = useCallback(() => {
    setLoginMethod('phone');
    setValidationError(null);
    setLoginStep('identifier');
    setPendingContact(null);
    setChannelOptions(null);
    auth.clearError();
  }, [auth]);

  const setEmailSignInModeAndClear = useCallback(
    (mode: EmailSignInMode) => {
      setEmailSignInMode(mode);
      setValidationError(null);
      auth.clearError();
    },
    [auth]
  );

  const handlePhoneNationalChange = useCallback(
    (digits: string) => {
      setPhoneNationalDigits(digits);
      clearErrors();
    },
    [clearErrors]
  );

  const handlePhoneCountryChange = useCallback(
    (iso: CountryCode) => {
      setPhoneCountry(iso);
      clearErrors();
    },
    [clearErrors]
  );

  const navigateToOtp = useCallback(
    (input: {
      contact: { email?: string; phoneE164?: string };
      channel: LoginOtpChannel;
      options?: LoginOtpOptions;
    }) => {
      navigation.navigate('OtpVerification', {
        channel: input.channel === 'sms' ? 'phone' : 'email',
        email: input.contact.email,
        phoneE164: input.contact.phoneE164,
        flow: 'login',
        availableChannels: input.options?.availableChannels,
        maskedEmail: input.options?.maskedEmail,
        maskedPhone: input.options?.maskedPhone,
        resendAvailableAt: auth.otpResendAvailableAt ?? undefined,
      });
    },
    [auth, navigation]
  );

  const startOtpForContact = useCallback(
    async (
      contact: { email?: string; phoneE164?: string },
      channel: LoginOtpChannel,
      options?: LoginOtpOptions
    ) => {
      const ok = contact.email
        ? await auth.requestPasswordlessEmailOtp(contact.email, channel)
        : contact.phoneE164
          ? await auth.requestPasswordlessSms(contact.phoneE164, channel)
          : false;
      if (!ok) return;
      navigateToOtp({ contact, channel, options });
    },
    [auth, navigateToOtp]
  );

  const autoStartNonce = useRef<number | null>(null);
  const autoStartInFlight = useRef(false);
  const [autoStarting, setAutoStarting] = useState(false);
  useEffect(() => {
    const prefill = route.params;
    const nonce = prefill?.autoStartNonce;
    if (!prefill?.autoStartOtp || nonce == null || autoStartNonce.current === nonce) return;
    if (autoStartInFlight.current) return;
    autoStartNonce.current = nonce;
    autoStartInFlight.current = true;
    setAutoStarting(true);
    const emailAddress = prefill.prefillEmail?.trim();
    const phoneE164 = prefill.prefillPhoneE164?.trim();
    void (async () => {
      try {
      if (emailAddress) {
        setLoginMethod('email');
        setEmailSignInMode('otp');
        setEmail(emailAddress);
        const contact = { email: emailAddress };
        const optionsResult = await fetchLoginOtpOptions({ email: contact.email });
        if (!optionsResult.ok) {
          setValidationError(optionsResult.error);
          return;
        }
        if (optionsResult.options.availableChannels.length <= 1) {
          await startOtpForContact(
            contact,
            optionsResult.options.defaultChannel,
            optionsResult.options
          );
          return;
        }
        setPendingContact(contact);
        setChannelOptions(optionsResult.options);
        setSelectedChannel(optionsResult.options.defaultChannel);
        setLoginStep('channel');
        return;
      }
      if (!phoneE164) return;
      const seeded = seedPhoneInputFromE164(phoneE164, getDeviceDefaultCountryCode());
      setLoginMethod('phone');
      setPhoneCountry(seeded.countryIso);
      setPhoneNationalDigits(seeded.nationalDigits);
      const contact = { phoneE164 };
      const optionsResult = await fetchLoginOtpOptions({ phone_number: phoneE164 });
      if (!optionsResult.ok) {
        setValidationError(optionsResult.error);
        return;
      }
      if (optionsResult.options.availableChannels.length <= 1) {
        await startOtpForContact(
          contact,
          optionsResult.options.defaultChannel,
          optionsResult.options
        );
        return;
      }
      setPendingContact(contact);
      setChannelOptions(optionsResult.options);
      setSelectedChannel(optionsResult.options.defaultChannel);
      setLoginStep('channel');
      } finally {
        autoStartInFlight.current = false;
        setAutoStarting(false);
      }
    })();
  }, [route.params, startOtpForContact]);

  const handleLogin = async () => {
    if (autoStarting) return;
    setValidationError(null);
    auth.clearError();

    if (loginStep === 'channel' && pendingContact && channelOptions) {
      await startOtpForContact(pendingContact, selectedChannel, channelOptions);
      return;
    }

    if (loginMethod === 'email') {
      if (!email.trim()) {
        setValidationError(t('auth.errors.requiredEmail'));
        return;
      }
      if (emailSignInMode === 'password') {
        if (!password) {
          setValidationError(t('auth.errors.requiredPassword'));
          return;
        }
        await auth.loginWithCredentials(email.trim(), password);
        return;
      }
      const contact = { email: email.trim() };
      const optionsResult = await fetchLoginOtpOptions({ email: contact.email });
      if (!optionsResult.ok) {
        setValidationError(optionsResult.error);
        return;
      }
      if (optionsResult.options.availableChannels.length <= 1) {
        await startOtpForContact(
          contact,
          optionsResult.options.defaultChannel,
          optionsResult.options
        );
        return;
      }
      setPendingContact(contact);
      setChannelOptions(optionsResult.options);
      setSelectedChannel(optionsResult.options.defaultChannel);
      setLoginStep('channel');
      return;
    }
    if (!phoneNationalDigits.trim()) {
      setValidationError(t('auth.errors.requiredPhone'));
      return;
    }
    const e164 = nationalDigitsToE164(phoneCountry, phoneNationalDigits);
    if (!e164) {
      setValidationError(t('auth.errors.invalidPhone'));
      return;
    }
    const contact = { phoneE164: e164 };
    const optionsResult = await fetchLoginOtpOptions({ phone_number: e164 });
    if (!optionsResult.ok) {
      setValidationError(optionsResult.error);
      return;
    }
    if (optionsResult.options.availableChannels.length <= 1) {
      await startOtpForContact(
        contact,
        optionsResult.options.defaultChannel,
        optionsResult.options
      );
      return;
    }
    setPendingContact(contact);
    setChannelOptions(optionsResult.options);
    setSelectedChannel(optionsResult.options.defaultChannel);
    setLoginStep('channel');
  };

  const displayError =
    validationError || (auth.error ? t(getAuthFlowErrorKey(auth.error)) : null);

  const ctaLabel =
    loginMethod === 'phone' || emailSignInMode === 'otp'
      ? t('auth.sendCodeButton')
      : t('auth.loginButton');

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.pageBackground }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      <AuthSettingsMenu onAboutPress={() => navigation.navigate('About')} />

      <ScrollView
        {...keyboardAwareScrollProps}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: scrollBottomPad, paddingTop: Math.max(32, insets.top + 8) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.form}>
          <View style={styles.logoWrap}>
            <Logo />
          </View>
          <Text variant="headlineMedium" style={[styles.title, { color: colors.text.primary }]}>
            {t('auth.login')}
          </Text>
          <Text variant="bodyMedium" style={[styles.subtitle, { color: colors.text.secondary }]}>
            {loginStep === 'channel'
              ? t(
                  'auth.otp.chooseChannelSubtitle',
                  'Choose where we should send your login code.'
                )
              : loginMethod === 'phone'
                ? t('auth.loginSubtitlePhone', 'Enter your phone number and we’ll send you a code.')
                : emailSignInMode === 'password'
                  ? t('auth.loginSubtitlePassword', 'Enter your email and password.')
                  : t('auth.loginSubtitleEmail', 'Enter your email and we’ll send you a code.')}
          </Text>

          {loginStep !== 'channel' ? <MobileSocialAuthButtons surface="login" /> : null}
          {/* Error banner — always visible at top of form */}
          {displayError ? (
            <NoticeBanner
              tone="error"
              message={displayError}
              style={styles.errorBanner}
            />
          ) : null}

          {loginStep === 'channel' && channelOptions ? (
            <>
              <MobileOtpChannelPicker
                value={selectedChannel}
                onChange={setSelectedChannel}
                availableChannels={channelOptions.availableChannels}
                maskedEmail={channelOptions.maskedEmail}
                maskedPhone={channelOptions.maskedPhone}
                disabled={auth.isLoading}
              />
              <Pressable
                onPress={() => {
                  setLoginStep('identifier');
                  setPendingContact(null);
                  setChannelOptions(null);
                }}
                disabled={auth.isLoading}
                style={styles.switchMethodLink}
                accessibilityRole="button"
              >
                <Text variant="bodyMedium" style={{ color: colors.primary.main }}>
                  {t('auth.otp.backToIdentifier', 'Use a different email or phone')}
                </Text>
              </Pressable>
            </>
          ) : loginMethod === 'phone' ? (
            <>
              <Text style={[styles.label, { color: colors.text.primary }, typography.subtitle2]}>
                {t('auth.phone')}
              </Text>
              <PhoneNumberInput
                countryIso={phoneCountry}
                nationalDigits={phoneNationalDigits}
                onCountryIsoChange={handlePhoneCountryChange}
                onNationalDigitsChange={handlePhoneNationalChange}
                hasError={!!displayError}
                disabled={auth.isLoading}
                autoFocus={!route.params?.autoStartOtp}
                onSubmitEditing={() => void handleLogin()}
              />
              <Pressable
                onPress={switchToEmail}
                disabled={auth.isLoading}
                style={styles.switchMethodLink}
                accessibilityRole="button"
              >
                <Text variant="bodyMedium" style={{ color: colors.primary.main }}>
                  {t('auth.useEmailInstead', 'Use email instead')}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              {/* Email input */}
              <TextInput
                mode="outlined"
                label={t('auth.email')}
                value={email}
                onChangeText={handleEmailChange}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                autoFocus={!route.params?.autoStartOtp}
                returnKeyType={emailSignInMode === 'password' ? 'next' : 'go'}
                submitBehavior={emailSignInMode === 'password' ? 'submit' : 'blurAndSubmit'}
                onSubmitEditing={() => {
                  if (emailSignInMode === 'password') passwordRef.current?.focus();
                  else void handleLogin();
                }}
                editable={!auth.isLoading}
                error={!!displayError}
                style={styles.textInput}
                accessibilityLabel={t('auth.email')}
              />

              {/* OTP / Password sub-toggle */}
              <View style={[styles.methodToggleRow, { borderColor: colors.divider }]}>
                <Pressable
                  onPress={() => setEmailSignInModeAndClear('otp')}
                  style={[
                    styles.methodToggleChip,
                    {
                      backgroundColor:
                        emailSignInMode === 'otp'
                          ? colors.primary.main + '22'
                          : 'transparent',
                      borderRadius: borderRadius.sm,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: emailSignInMode === 'otp' }}
                >
                  <Text
                    variant="labelMedium"
                    style={{
                      color:
                        emailSignInMode === 'otp'
                          ? colors.primary.main
                          : colors.text.secondary,
                      fontWeight: emailSignInMode === 'otp' ? '700' : '400',
                    }}
                  >
                    {t('auth.signInWithOtp', 'Send code')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setEmailSignInModeAndClear('password')}
                  style={[
                    styles.methodToggleChip,
                    {
                      backgroundColor:
                        emailSignInMode === 'password'
                          ? colors.primary.main + '22'
                          : 'transparent',
                      borderRadius: borderRadius.sm,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: emailSignInMode === 'password' }}
                >
                  <Text
                    variant="labelMedium"
                    style={{
                      color:
                        emailSignInMode === 'password'
                          ? colors.primary.main
                          : colors.text.secondary,
                      fontWeight: emailSignInMode === 'password' ? '700' : '400',
                    }}
                  >
                    {t('auth.signInWithPassword', 'Password')}
                  </Text>
                </Pressable>
              </View>

              {/* Password field */}
              {emailSignInMode === 'password' ? (
                <TextInput
                  ref={passwordRef}
                  mode="outlined"
                  label={t('auth.password')}
                  value={password}
                  onChangeText={handlePasswordChange}
                  secureTextEntry={!passwordVisible}
                  textContentType="password"
                  autoComplete="current-password"
                  returnKeyType="go"
                  onSubmitEditing={() => void handleLogin()}
                  editable={!auth.isLoading}
                  error={!!displayError}
                  style={styles.textInput}
                  accessibilityLabel={t('auth.password')}
                  right={
                    <TextInput.Icon
                      icon={passwordVisible ? 'eye-off' : 'eye'}
                      onPress={() => setPasswordVisible((v) => !v)}
                    />
                  }
                />
              ) : null}

              {/* Forgot password */}
              {emailSignInMode === 'password' ? (
                <Pressable
                  style={styles.forgotLink}
                  onPress={() => navigation.navigate('ResetPassword')}
                  disabled={auth.isLoading}
                  accessibilityRole="button"
                >
                  <Text variant="bodySmall" style={{ color: colors.primary.main }}>
                    {t('auth.resetPassword.title', 'Reset password')}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={switchToPhone}
                disabled={auth.isLoading}
                style={styles.switchMethodLink}
                accessibilityRole="button"
              >
                <Text variant="bodyMedium" style={{ color: colors.primary.main }}>
                  {t('auth.usePhoneInstead', 'Use phone instead')}
                </Text>
              </Pressable>
            </>
          )}

          <AppButton
            label={ctaLabel}
            onPress={() => void handleLogin()}
            loading={auth.isLoading || autoStarting}
            disabled={autoStarting}
            fullWidth
            style={styles.ctaButton}
          />

          <View style={[styles.signupBlock, { borderTopColor: colors.divider }]}>
            {savedAccounts.shouldShowContinueAs ? (
              <Pressable
                onPress={() => navigation.navigate('SavedAccounts', { mode: 'continue' })}
                disabled={auth.isLoading}
                style={styles.switchMethodLink}
                accessibilityRole="button"
              >
                <Text variant="bodyMedium" style={{ color: colors.primary.main }}>
                  {t('savedAccounts.backToSavedAccounts', 'Back to saved accounts')}
                </Text>
              </Pressable>
            ) : null}
            <Text
              variant="bodyMedium"
              style={[styles.signupPrompt, { color: colors.text.primary }]}
            >
              {t('auth.noAccount', 'No account yet?')}
            </Text>
            <Button
              mode="outlined"
              onPress={() => navigation.navigate('Signup')}
              disabled={auth.isLoading}
              style={styles.signupButton}
              labelStyle={styles.signupButtonLabel}
            >
              {t('auth.signup', 'Sign up')}
            </Button>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    paddingVertical: 32,
  },
  form: {
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
  },
  logoWrap: {
    marginBottom: 24,
    alignItems: 'center',
  },
  title: {
    marginBottom: 8,
    textAlign: 'center',
    fontWeight: '800',
  },
  subtitle: {
    textAlign: 'center',
    marginBottom: 20,
    paddingHorizontal: 16,
  },
  errorBanner: {
    marginBottom: 16,
  },
  label: {
    marginBottom: 8,
    marginTop: 4,
  },
  textInput: {
    marginBottom: 8,
  },
  methodToggleRow: {
    flexDirection: 'row',
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    padding: 4,
    marginBottom: 8,
  },
  methodToggleChip: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  forgotLink: {
    alignSelf: 'flex-end',
    paddingVertical: 4,
    paddingHorizontal: 2,
    marginBottom: 4,
    minHeight: 44,
    justifyContent: 'center',
  },
  switchMethodLink: {
    alignItems: 'center',
    paddingVertical: 12,
    minHeight: 44,
    justifyContent: 'center',
  },
  ctaButton: {
    marginTop: 8,
  },
  signupBlock: {
    marginTop: 28,
    paddingTop: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'stretch',
    gap: 12,
  },
  signupPrompt: {
    textAlign: 'center',
    fontWeight: '600',
  },
  signupButton: {
    alignSelf: 'stretch',
  },
  signupButtonLabel: {
    fontSize: 16,
    fontWeight: '700',
  },
});

export default observer(LoginScreen);

