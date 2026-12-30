import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import type { CountryCode } from 'libphonenumber-js';
import { isValidPhoneNumber } from 'libphonenumber-js';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivityIndicator, Button, IconButton, Text } from 'react-native-paper';
import {
  mainInterestForActivities,
  restaurantAnswerForActivities,
} from './onboarding/PreSignupFlowScreen';
import { ContactStep } from '../../components/signup/steps/ContactStep';
import { PersonasStep } from '../../components/signup/steps/PersonasStep';
import { AgentFocusStep } from '../../components/signup/steps/AgentFocusStep';
import { StoreLocationStep } from '../../components/signup/steps/StoreLocationStep';
import { RestaurantSetupStep } from '../../components/business/location-setup/RestaurantSetupStep';
import { CommissionModelSetupStep } from '../../components/business/location-setup/CommissionModelSetupStep';
import { WorkingHoursSetupStep } from '../../components/business/location-setup/WorkingHoursSetupStep';
import { applySignupPreselection } from '../../components/signup/wizard/applyPreselection';
import { buildSignupPayload } from '../../components/signup/wizard/buildSignupPayload';
import {
  loadSignupDraft,
  useSignupDraft,
} from '../../components/signup/wizard/useSignupDraft';
import { useSignupWizard } from '../../components/signup/wizard/useSignupWizard';
import {
  createDefaultSignupValues,
  emptyStoreLocation,
  isStoreLocationComplete,
  legacyUserTypeFromPersonas,
  normalizeSignupWizardValues,
  type SignupWizardValues,
  type WizardStepId,
} from '../../components/signup/wizard/types';
import { resolveTypedSignupAddress } from '../../utils/resolveTypedSignupAddress';
import type { PickerRow } from '../../components/forms/SearchablePickerModal';
import { useTheme } from '../../contexts/ThemeContext';
import { ConfirmActionDialog } from '../../components/dialogs/ConfirmActionDialog';
import { useSignupEmailAvailability, isValidEmailFormat } from '../../hooks/useSignupEmailAvailability';
import { useSignupPhoneAvailability } from '../../hooks/useSignupPhoneAvailability';
import { authStoreErrorText } from '../../utils/authStoreErrorText';
import { useSignupExistingAccountLogin } from '../../hooks/useSignupExistingAccountLogin';
import { useAgentReferralLookup } from '../../hooks/useAgentReferralLookup';
import type { AgentReferralLookupResult } from '../../hooks/useAgentReferralLookup';
import {
  countrySupportsStripe,
  filterSignupEnabledCountries,
  useSupportedCountries,
} from '../../hooks/useSupportedCountries';
import {
  keyboardAwareScrollProps,
} from '../../hooks/useKeyboardVerticalOffset';
import type { SignupScreenProps } from '../../navigation/types';
import { STORAGE_KEYS } from '../../constants/storageKeys';
import { isAfricanMarketCountry, SIGNUP_COUNTRY_CODES } from '../../constants/marketCountries';
import { applyFtueSignupPrefill, loadFtueSignupPrefill } from '../../utils/ftueSignupPrefill';
import {
  getPhoneAvailability,
  postSignupStart,
  type SignupStartPersona,
} from '../../services/publicAuthApi';
import StorageService from '../../services/storage/StorageService';
import { useStore } from '../../stores/RootStore';
import { getDeviceDefaultCountryCode } from '../../utils/deviceDefaultCountry';
import { nationalDigitsToE164 } from '../../utils/phoneLoginUsername';
import { getAuthFlowErrorKey } from '../../utils/authErrorI18nKey';
import { trackSignupStarted } from '../../utils/ftueAnalytics';
import { ProgressTrail } from '../../components/common/ProgressTrail';
import { useMarketBusinessPricing } from '../../hooks/useMarketBusinessPricing';
import {
  canSubmitWorkingHours,
  currencyForCountryCode,
} from '../../utils/locationSetupHelpers';

function SignupScreen({ navigation, route }: SignupScreenProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { auth } = useStore();
  const defaultCountry = useMemo(() => getDeviceDefaultCountryCode(), []);
  const preselectedPersona = route.params?.preselectedPersona;
  const preselectedMainInterest = route.params?.preselectedMainInterest;
  const preselectedRestaurant = route.params?.preselectedRestaurant;
  const presignup = route.params?.presignup;
  const signupSource = route.params?.source ?? 'organic';

  const [values, setValues] = useState<SignupWizardValues>(() => {
    return applySignupPreselection(createDefaultSignupValues(defaultCountry), route.params);
  });
  const [draftReady, setDraftReady] = useState(false);
  const [restoredStepId, setRestoredStepId] = useState<WizardStepId | null>(null);
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [otpChannel, setOtpChannel] = useState<'email' | 'sms'>('email');
  const otpChannelTouchedRef = useRef(false);

  const { emailTaken, checkingEmail } = useSignupEmailAvailability(values.contact.email);
  const existingAccountLogin = useSignupExistingAccountLogin(
    navigation,
    values.contact.email
  );
  const { countries: supportedCountries, loading: countriesLoading } =
    useSupportedCountries();
  const {
    result: referralLookup,
    loading: referralLookupLoading,
    error: referralLookupError,
  } = useAgentReferralLookup(values.business.referralAgentCode);
  const [verifiedReferral, setVerifiedReferral] =
    useState<AgentReferralLookupResult | null>(null);
  const effectiveReferralLookup =
    referralLookup ??
    (referralLookupLoading &&
    verifiedReferral &&
    verifiedReferral.agentCode.toUpperCase() ===
      values.business.referralAgentCode.trim().toUpperCase()
      ? verifiedReferral
      : null);

  const {
    steps,
    stepIndex,
    activeStepId,
    currentStep,
    totalSteps,
    isFirst,
    isLast,
    goNext,
    goBack,
    goToStepId,
    setStepIndex,
  } = useSignupWizard(values, {
    skipPersonas:
      Boolean(presignup) &&
      (!values.personas.includes('business') || Boolean(presignup?.businessName.trim())),
    skipRestaurant:
      restaurantAnswerForActivities(presignup?.activities ?? []) !== null,
  });

  // Apply the choices made in the pre-signup flow (role, activities, business name, referral).
  useEffect(() => {
    if (!presignup) return;
    setValues((prev) => {
      const isBusiness = presignup.role === 'business';
      const restaurant = restaurantAnswerForActivities(presignup.activities);
      return {
        ...prev,
        personas: [presignup.role],
        isRestaurant: restaurant !== null ? restaurant : prev.isRestaurant,
        business: {
          ...prev.business,
          name: isBusiness && presignup.businessName.trim() ? presignup.businessName.trim() : prev.business.name,
          mainInterest: isBusiness && presignup.activities.length
            ? mainInterestForActivities(presignup.activities)
            : prev.business.mainInterest,
          referralAgentCode: presignup.referralCode.trim() || prev.business.referralAgentCode,
        },
      };
    });
  }, [presignup]);

  useEffect(() => {
    let active = true;
    void Promise.all([loadSignupDraft(), loadFtueSignupPrefill()]).then(([draft, prefill]) => {
      if (!active) return;
      if (draft?.values) {
        setValues(
          applyFtueSignupPrefill(
            applySignupPreselection(
              normalizeSignupWizardValues(draft.values, defaultCountry),
              {
                preselectedPersona,
                preselectedMainInterest,
                preselectedRestaurant,
              }
            ),
            prefill,
            { allowCountry: false }
          )
        );
        setRestoredStepId(draft.activeStepId);
      } else if (prefill) {
        setValues((prev) =>
          applyFtueSignupPrefill(prev, prefill, {
            allowCountry: true,
            allowedCountries: SIGNUP_COUNTRY_CODES,
          })
        );
      }
      setDraftReady(true);
    });
    return () => {
      active = false;
    };
  }, [preselectedPersona, preselectedMainInterest, preselectedRestaurant]);

  useEffect(() => {
    if (!preselectedPersona) return;
    setValues((prev) =>
      applySignupPreselection(prev, {
        preselectedPersona,
        preselectedMainInterest,
        preselectedRestaurant,
      })
    );
  }, [preselectedPersona, preselectedMainInterest, preselectedRestaurant]);

  useEffect(() => {
    if (!restoredStepId) return;
    const idx = steps.findIndex((s) => s.id === restoredStepId);
    if (idx >= 0) setStepIndex(idx);
    setRestoredStepId(null);
  }, [restoredStepId, steps, setStepIndex]);

  // Stale errors left by SavedAccountsScreen / LoginScreen (e.g. the
  // savedAccounts.errors.signInRequired key) must not leak onto signup.
  useEffect(() => {
    auth.clearError();
  }, []);

  const bootstrapReady = draftReady && !countriesLoading;
  useSignupDraft(values, activeStepId, bootstrapReady);

  const supportsStripe = useMemo(
    () => countrySupportsStripe(supportedCountries, values.country),
    [supportedCountries, values.country]
  );

  const postalCodeRequired = useMemo(() => {
    const match = supportedCountries.find(
      (c) => c.code?.toUpperCase() === values.country.toUpperCase()
    );
    return !!match?.postalCodeRequired;
  }, [supportedCountries, values.country]);

  const countryRows = useMemo<PickerRow[]>(
    () =>
      filterSignupEnabledCountries(supportedCountries)
        .map((c) => ({ id: c.code.toUpperCase(), title: c.name }))
        .sort((a, b) => a.title.localeCompare(b.title)),
    [supportedCountries]
  );

  const hasBusinessPersona = values.personas.includes('business');
  const marketPricing = useMarketBusinessPricing(values.country, hasBusinessPersona);
  const marketCurrency = useMemo(
    () => currencyForCountryCode(values.country),
    [values.country]
  );

  const countryLabel = useMemo(
    () =>
      countryRows.find((r) => r.id === values.country)?.title ||
      values.country ||
      t('addresses.pickCountry', 'Select country'),
    [countryRows, values.country, t]
  );

  const applyCountry = useCallback((code: string) => {
    const iso = code.toUpperCase();
    setValues((prev) => {
      if (prev.country === iso) {
        return {
          ...prev,
          contact: {
            ...prev.contact,
            phoneCountry: iso as CountryCode,
          },
        };
      }
      return {
        ...prev,
        country: iso,
        contact: {
          ...prev.contact,
          phoneCountry: iso as CountryCode,
          phoneNationalDigits: '',
        },
        storeLocation: emptyStoreLocation(iso),
      };
    });
    setCountryPickerOpen(false);
  }, []);

  useEffect(() => {
    if (!draftReady || countryRows.length === 0) return;
    if (countryRows.some((r) => r.id === values.country)) return;
    applyCountry(countryRows[0].id);
  }, [draftReady, countryRows, values.country, applyCountry]);

  const phoneE164 = useMemo(
    () =>
      nationalDigitsToE164(
        values.country as CountryCode,
        values.contact.phoneNationalDigits
      ),
    [values.country, values.contact.phoneNationalDigits]
  );

  useEffect(() => {
    otpChannelTouchedRef.current = false;
  }, [values.country]);

  useEffect(() => {
    if (otpChannelTouchedRef.current) return;
    if (!phoneE164) {
      setOtpChannel('email');
      return;
    }
    setOtpChannel(isAfricanMarketCountry(values.country) ? 'sms' : 'email');
  }, [phoneE164, values.country]);

  const phoneValid = Boolean(phoneE164 && isValidPhoneNumber(phoneE164));
  const phoneEntered = values.contact.phoneNationalDigits.trim().length > 0;
  // Only check availability once the number is a valid E.164 (null otherwise,
  // which also covers an empty optional phone in Stripe countries).
  const { phoneTaken, checkingPhone } = useSignupPhoneAvailability(
    phoneValid ? phoneE164 : null
  );
  const phoneOkOnContact = supportsStripe ? !phoneEntered || phoneValid : phoneValid;

  const canAdvanceFromCountry = useMemo(() => {
    if (countriesLoading || countryRows.length === 0) return false;
    if (!values.country.trim()) return false;
    return countryRows.some((r) => r.id === values.country);
  }, [countriesLoading, values.country, countryRows]);

  const canAdvanceFromContact = useMemo(() => {
    if (!canAdvanceFromCountry) return false;
    if (!values.contact.firstName.trim() || !values.contact.lastName.trim()) return false;
    if (!isValidEmailFormat(values.contact.email) || emailTaken || checkingEmail) return false;
    if (phoneTaken || checkingPhone) return false;
    return phoneOkOnContact;
  }, [
    canAdvanceFromCountry,
    values.contact,
    emailTaken,
    checkingEmail,
    phoneTaken,
    checkingPhone,
    phoneOkOnContact,
  ]);

  const canAdvanceFromPersonas = useMemo(() => {
    if (values.personas.length === 0) return false;
    if (values.personas.includes('business') && !values.business.name.trim()) return false;
    return true;
  }, [values.personas, values.business.name, values.business.website]);

  const canAdvanceFromAgentFocus = Boolean(values.agentFocus);

  const canAdvanceFromStore = useMemo(
    () => isStoreLocationComplete(values.storeLocation, postalCodeRequired),
    [values.storeLocation, postalCodeRequired]
  );

  const patchContact = useCallback(
    (partial: Partial<SignupWizardValues['contact']>) => {
      setValues((prev) => ({ ...prev, contact: { ...prev.contact, ...partial } }));
    },
    []
  );

  const togglePersona = useCallback((p: SignupStartPersona) => {
    setValues((prev) => {
      if (prev.personas.length === 1 && prev.personas[0] === p) return prev;
      return { ...prev, personas: [p] };
    });
  }, []);

  const handleBack = useCallback(() => {
    setLocalError(null);
    goBack();
  }, [goBack]);

  const handlePhoneLoginInstead = useCallback(() => {
    if (phoneE164) existingAccountLogin.offerPhoneLogin(phoneE164);
  }, [existingAccountLogin.offerPhoneLogin, phoneE164]);

  const handleLoginInstead = useCallback(() => {
    void existingAccountLogin.loginWithTakenEmail().then((err) => {
      if (err) setLocalError(t(getAuthFlowErrorKey(err)));
    });
  }, [existingAccountLogin.loginWithTakenEmail, t]);

  const canAdvanceFromRestaurant = values.isRestaurant !== null;
  const canAdvanceFromWorkingHours = canSubmitWorkingHours(
    values.workingHoursMode,
    values.operatingHours,
    null,
    values.isRestaurant === true
  );

  const handleNext = useCallback(async () => {
    setLocalError(null);
    if (activeStepId === 'contact') {
      if (!canAdvanceFromContact) {
        if (!supportsStripe && !phoneValid) {
          setLocalError(
            t(
              'auth.signupFlow.phoneRequiredForCountry',
              'A phone number is required for this country.'
            )
          );
        }
        return;
      }
      if (phoneE164) {
        try {
          const { taken } = await getPhoneAvailability(phoneE164);
          if (taken) {
            setLocalError(
              t('auth.signupFlow.phoneTaken', 'This phone number is already registered.')
            );
            existingAccountLogin.offerPhoneLogin(phoneE164);
            return;
          }
        } catch (e: unknown) {
          setLocalError(
            e instanceof Error ? e.message : t('auth.errors.network', 'Connection problem.')
          );
          return;
        }
      }
      goNext();
      return;
    }
    if (activeStepId === 'personas') {
      if (!canAdvanceFromPersonas) return;
      goNext();
      return;
    }
    if (activeStepId === 'agentFocus') {
      if (!canAdvanceFromAgentFocus) return;
      goNext();
      return;
    }
    if (activeStepId === 'storeLocation') {
      if (!canAdvanceFromStore) {
        // Typed an address without picking a suggestion: try the top match first.
        const resolved = await resolveTypedSignupAddress(values.storeLocation);
        if (resolved && isStoreLocationComplete(resolved, postalCodeRequired)) {
          setValues((prev) => ({ ...prev, storeLocation: resolved }));
          setLocalError(null);
          goNext();
          return;
        }
        setLocalError(
          values.storeLocation.address_line_1.trim()
            ? t(
                'auth.signupFlow.storeAddressNotFound',
                'We could not find this address. Pick one from the suggestions, or tap "Enter address manually".'
              )
            : t('auth.signupFlow.storeAddressRequired', 'Enter your store address.')
        );
        return;
      }
      goNext();
      return;
    }
    if (activeStepId === 'restaurant') {
      if (!canAdvanceFromRestaurant) return;
      goNext();
      return;
    }
    if (activeStepId === 'commissionModel') {
      goNext();
    }
  }, [
    canAdvanceFromRestaurant,
    activeStepId,
    canAdvanceFromContact,
    canAdvanceFromPersonas,
    canAdvanceFromAgentFocus,
    canAdvanceFromStore,
    values.storeLocation,
    postalCodeRequired,
    phoneE164,
    phoneValid,
    supportsStripe,
    goNext,
    existingAccountLogin.offerPhoneLogin,
    t,
  ]);

  const handleCreateAccount = useCallback(async (opts?: { skipWorkingHours?: boolean }) => {
    const skipWorkingHours = opts?.skipWorkingHours === true;
    if (!canAdvanceFromContact || !canAdvanceFromPersonas || !canAdvanceFromCountry) return;
    if (values.personas.includes('business')) {
      if (!canAdvanceFromStore || !canAdvanceFromRestaurant) return;
      if (!skipWorkingHours && !canAdvanceFromWorkingHours) return;
    }
    if (values.personas.includes('agent') && !canAdvanceFromAgentFocus) return;
    if (!phoneE164 && !supportsStripe) return;

    setSubmitting(true);
    setLocalError(null);
    auth.clearError();

    const trimmedReferral = values.business.referralAgentCode.trim();
    const needsReferralValidation =
      values.personas.includes('business') ||
      values.personas.includes('agent') ||
      trimmedReferral.length > 0;
    if (needsReferralValidation && trimmedReferral.length > 0) {
      if (trimmedReferral.length !== 6) {
        setSubmitting(false);
        setLocalError(
          t('referrals.invalidCodeLength', 'Referral code must be 6 characters.')
        );
        return;
      }
      if (referralLookupLoading && !effectiveReferralLookup) {
        setSubmitting(false);
        setLocalError(
          t(
            'agent.referrals.lookupLoading',
            'Looking up agent... Please wait a moment and try again.'
          )
        );
        return;
      }
      if (
        !effectiveReferralLookup ||
        (referralLookupError && !effectiveReferralLookup) ||
        effectiveReferralLookup.agentCode !== trimmedReferral.toUpperCase()
      ) {
        setSubmitting(false);
        setLocalError(t('agent.referrals.lookupError', 'No agent found for this code'));
        return;
      }
    }

    const payload = buildSignupPayload({ values, phoneE164, skipWorkingHours, signupActivities: presignup?.activities });
    const primaryPersona = legacyUserTypeFromPersonas(values.personas);
    const trimmedEmail = values.contact.email.trim().toLowerCase();
    const hasPhone = Boolean(phoneE164);
    const defaultSms = hasPhone && isAfricanMarketCountry(values.country);
    const preferredChannel =
      otpChannel === 'sms' || otpChannel === 'email'
        ? otpChannel
        : defaultSms
          ? 'sms'
          : 'email';
    const useSms = preferredChannel === 'sms' && hasPhone;

    try {
      trackSignupStarted({
        source: signupSource,
        persona: primaryPersona,
      });
      const res = await postSignupStart({
        ...payload,
        verification_channel: useSms ? 'sms' : 'email',
      });
      await StorageService.setString(
        STORAGE_KEYS.pendingSignupAttemptId,
        res.attemptId
      );
      auth.setSignupWelcomePersona(primaryPersona);
      setSubmitting(false);
      navigation.navigate('OtpVerification', {
        channel: res.channel === 'sms' ? 'phone' : 'email',
        email: trimmedEmail || undefined,
        phoneE164: phoneE164 || undefined,
        flow: 'signup',
        signupSource,
        attemptId: res.attemptId,
        availableChannels: res.availableChannels,
        maskedEmail: res.maskedEmail,
        maskedPhone: res.maskedPhone,
        resendAvailableAt: res.resendAvailableAt,
      });
    } catch (e: unknown) {
      setSubmitting(false);
      const msg = e instanceof Error ? e.message : '';
      setLocalError(
        msg ||
          t(
            'auth.signupFlow.createError',
            'Unable to start verification at this time.'
          )
      );
    }
  }, [
    canAdvanceFromContact,
    canAdvanceFromPersonas,
    canAdvanceFromCountry,
    canAdvanceFromStore,
    canAdvanceFromRestaurant,
    canAdvanceFromWorkingHours,
    canAdvanceFromAgentFocus,
    values,
    phoneE164,
    otpChannel,
    supportsStripe,
    signupSource,
    auth,
    referralLookupLoading,
    referralLookupError,
    effectiveReferralLookup,
    navigation,
    t,
  ]);

  const stepTitle = currentStep
    ? t(currentStep.labelKey, currentStep.labelDefault)
    : '';
  const stepSubtitle =
    currentStep && currentStep.subtitleDefault
      ? t(currentStep.subtitleKey, currentStep.subtitleDefault)
      : '';

  const nextDisabled =
    submitting ||
    (activeStepId === 'contact' && !canAdvanceFromContact) ||
    (activeStepId === 'personas' && !canAdvanceFromPersonas) ||
    (activeStepId === 'agentFocus' && !canAdvanceFromAgentFocus) ||
    (activeStepId === 'restaurant' && !canAdvanceFromRestaurant) ||
    (activeStepId === 'workingHours' && !canAdvanceFromWorkingHours);

  const authStoreError = authStoreErrorText(auth.error, t);

  const footerPad = Math.max(insets.bottom, spacing.sm) + spacing.xs;

  const goHome = useCallback(() => {
    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    const tabNav = navigation.getParent();
    if (tabNav) {
      tabNav.navigate('HomeTab' as never);
    }
  }, [navigation]);

  return (
    <View style={[styles.container, { backgroundColor: SIGNUP_CANVAS }]}>
      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top,
            backgroundColor: 'transparent',
            borderBottomColor: 'transparent',
          },
        ]}
      >
        <IconButton
          icon="close"
          mode="contained-tonal"
          size={20}
          onPress={goHome}
          accessibilityLabel={t('auth.signupFlow.browseHome', 'Browse items')}
        />
        <View style={styles.topBarCenter}>
          <ProgressTrail
            steps={totalSteps}
            current={stepIndex}
            accessibilityLabel={t(
              'auth.signupFlow.stepProgress',
              'Step {{current}} of {{total}}',
              { current: stepIndex + 1, total: totalSteps }
            )}
          />
        </View>
        {isFirst ? (
          <Button
            mode="text"
            compact
            onPress={() => navigation.replace('Login')}
            disabled={submitting}
            style={styles.topLoginBtn}
          >
            {t('auth.login', 'Log in')}
          </Button>
        ) : (
          <View style={styles.topBarSpacer} />
        )}
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}
      >
        <ScrollView
          {...keyboardAwareScrollProps}
          automaticallyAdjustKeyboardInsets={false}
          contentContainerStyle={[
            styles.scroll,
            styles.scrollCentered,
            { paddingBottom: spacing.md },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
          <Text
            variant="titleLarge"
            style={[styles.stepTitle, { color: colors.text.primary }]}
          >
            {stepTitle}
          </Text>
          {stepSubtitle ? (
            <Text
              variant="bodyMedium"
              style={[styles.stepSubtitle, { color: colors.text.secondary }]}
            >
              {stepSubtitle}
            </Text>
          ) : null}

          {!bootstrapReady ? (
            <ActivityIndicator style={{ marginVertical: spacing.xl }} />
          ) : (
            <>
              {activeStepId === 'contact' ? (
                <>
                  <ContactStep
                  country={values.country}
                  countryLabel={countryLabel}
                  countryRows={countryRows}
                  countryPickerOpen={countryPickerOpen}
                  onOpenCountryPicker={() => setCountryPickerOpen(true)}
                  onCloseCountryPicker={() => setCountryPickerOpen(false)}
                  onSelectCountry={applyCountry}
                  firstName={values.contact.firstName}
                  lastName={values.contact.lastName}
                  email={values.contact.email}
                  phoneCountry={values.country as CountryCode}
                  phoneNationalDigits={values.contact.phoneNationalDigits}
                  emailTaken={emailTaken}
                  checkingEmail={checkingEmail}
                  phoneTaken={phoneTaken}
                  checkingPhone={checkingPhone}
                  onPhoneLoginInstead={handlePhoneLoginInstead}
                  disabled={submitting}
                  phoneOptional={supportsStripe}
                  disableCountryPicker
                  onChangeFirstName={(v) => patchContact({ firstName: v })}
                  onChangeLastName={(v) => patchContact({ lastName: v })}
                  onChangeEmail={(v) => patchContact({ email: v })}
                  onChangePhoneCountry={(v) => patchContact({ phoneCountry: v })}
                  onChangePhoneNationalDigits={(v) => patchContact({ phoneNationalDigits: v })}
                  onLoginInstead={handleLoginInstead}
                  loginInsteadBusy={existingAccountLogin.busy}
                />
                </>
              ) : null}

              {activeStepId === 'personas' ? (
                <PersonasStep
                  personas={values.personas}
                  businessName={values.business.name}
                  referralAgentCode={values.business.referralAgentCode}
                  disabled={submitting}
                  onTogglePersona={togglePersona}
                  onChangeBusinessName={(name) =>
                    setValues((prev) => ({ ...prev, business: { ...prev.business, name } }))
                  }
                  onChangeReferralAgentCode={(referralAgentCode) =>
                    setValues((prev) => ({
                      ...prev,
                      business: { ...prev.business, referralAgentCode },
                    }))
                  }
                  onVerifiedReferralLookup={setVerifiedReferral}
                />
              ) : null}

              {activeStepId === 'agentFocus' ? (
                <AgentFocusStep
                  value={values.agentFocus}
                  disabled={submitting}
                  onChange={(agentFocus) =>
                    setValues((prev) => ({ ...prev, agentFocus }))
                  }
                />
              ) : null}

              {activeStepId === 'storeLocation' ? (
                <StoreLocationStep
                  value={values.storeLocation}
                  onChange={(storeLocation) => setValues((prev) => ({ ...prev, storeLocation }))}
                  disabled={submitting}
                  postalCodeRequired={postalCodeRequired}
                />
              ) : null}

              {activeStepId === 'restaurant' ? (
                <RestaurantSetupStep
                  value={values.isRestaurant}
                  onChange={(isRestaurant) =>
                    setValues((prev) => ({ ...prev, isRestaurant }))
                  }
                  itemCommissionPercent={marketPricing.itemCommissionPercent}
                  restaurantCommissionPercent={marketPricing.restaurantCommissionPercent}
                  countryName={countryLabel}
                  disabled={submitting}
                />
              ) : null}

              {activeStepId === 'commissionModel' ? (
                <CommissionModelSetupStep
                  value={values.commissionPricingMode}
                  onChange={(commissionPricingMode) =>
                    setValues((prev) => ({ ...prev, commissionPricingMode }))
                  }
                  isRestaurant={values.isRestaurant === true}
                  commissionPercent={
                    values.isRestaurant === true
                      ? marketPricing.restaurantCommissionPercent
                      : marketPricing.itemCommissionPercent
                  }
                  currency={marketCurrency}
                  countryName={countryLabel}
                  onPressChangeRestaurant={() => goToStepId('restaurant')}
                  disabled={submitting}
                />
              ) : null}

              {activeStepId === 'workingHours' ? (
                <WorkingHoursSetupStep
                  mode={values.workingHoursMode}
                  onChangeMode={(mode) => {
                    if (mode === 'primary') return;
                    setValues((prev) => ({ ...prev, workingHoursMode: mode }));
                  }}
                  customHours={values.operatingHours}
                  onChangeCustomHours={(operatingHours) =>
                    setValues((prev) => ({ ...prev, operatingHours }))
                  }
                  isRestaurant={values.isRestaurant === true}
                  disabled={submitting}
                />
              ) : null}

              {localError ? (
                <Text style={[styles.err, { color: colors.error.main }]}>{localError}</Text>
              ) : null}
              {authStoreError ? (
                <Text style={[styles.err, { color: colors.error.main }]}>{authStoreError}</Text>
              ) : null}
            </>
          )}
          </View>
        </ScrollView>

        {bootstrapReady ? (
          <View
            style={[
              styles.footer,
              {
                paddingBottom: footerPad,
                paddingHorizontal: spacing.lg,
                paddingTop: spacing.sm,
                backgroundColor: 'transparent',
                borderTopColor: 'transparent',
              },
            ]}
          >
            <View style={styles.navRow}>
              {!isFirst ? (
                <Button
                  mode="outlined"
                  onPress={handleBack}
                  disabled={submitting}
                  style={[styles.navBtn, isLast ? styles.navBtnBack : styles.navBtnHalf]}
                  contentStyle={styles.navBtnContent}
                >
                  {t('common.back', 'Back')}
                </Button>
              ) : null}
              {!isLast ? (
                <Button
                  mode="contained"
                  onPress={() => void handleNext()}
                  disabled={nextDisabled}
                  style={[
                    styles.navBtn,
                    isFirst ? styles.navBtnFull : styles.navBtnHalf,
                  ]}
                  contentStyle={styles.navBtnContent}
                >
                  {t('common.next', 'Next')}
                </Button>
              ) : (
                <Button
                  mode="contained"
                  onPress={() => void handleCreateAccount()}
                  disabled={nextDisabled}
                  style={[styles.navBtn, styles.navBtnCreate]}
                  contentStyle={styles.navBtnContent}
                  labelStyle={styles.createAccountLabel}
                >
                  {submitting ? (
                    <ActivityIndicator color={colors.primary.contrast} />
                  ) : (
                    t('auth.signupFlow.createAccount', 'Create account')
                  )}
                </Button>
              )}
            </View>
            {activeStepId === 'workingHours' ? (
              <Button
                mode="outlined"
                onPress={() => void handleCreateAccount({ skipWorkingHours: true })}
                disabled={submitting}
                style={{ marginTop: spacing.xs, borderRadius: 12 }}
                contentStyle={styles.navBtnContent}
                testID="signup-hours-set-later"
              >
                {t('locationSetup.hours.setLater', 'Set later')}
              </Button>
            ) : null}
          </View>
        ) : null}
      </KeyboardAvoidingView>
      <ConfirmActionDialog
        visible={!!existingAccountLogin.prompt}
        title={t('auth.signupFlow.loginInsteadTitle', 'Log in instead?')}
        message={t(
          'auth.signupFlow.loginInsteadPhone',
          'This phone number is already registered. Would you like to log in with it?'
        )}
        cancelLabel={t('auth.signupFlow.loginInsteadNo', 'No')}
        confirmLabel={t('auth.signupFlow.loginInsteadYes', 'Yes')}
        loading={existingAccountLogin.busy}
        onDismiss={existingAccountLogin.dismiss}
        onConfirm={() => {
          void existingAccountLogin.confirm().then((err) => {
            if (err) setLocalError(t(getAuthFlowErrorKey(err)));
          });
        }}
      />
    </View>
  );
}

/** Soft Rendasua-tinted canvas behind the white step card. */
const SIGNUP_CANVAS = '#F2F6FC';

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    minHeight: 48,
    gap: 8,
  },
  topBarCenter: {
    flex: 1,
    justifyContent: 'center',
  },
  topLoginBtn: {
    minWidth: 56,
  },
  topBarSpacer: {
    width: 48,
  },
  scroll: {
    paddingHorizontal: 16,
    paddingTop: 14,
    maxWidth: 480,
    alignSelf: 'center',
    width: '100%',
  },
  // Centre the card between the progress bar and the CTA; when content is
  // taller than the viewport (keyboard open, small screens) it simply scrolls.
  scrollCentered: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E3E8F0',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 20,
    shadowColor: '#0B2E6F',
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  stepTitle: {
    fontWeight: '700',
    marginBottom: 12,
  },
  stepSubtitle: {
    marginTop: -6,
    marginBottom: 12,
  },
  err: { marginTop: 10 },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  navBtn: { height: 48 },
  navBtnHalf: { flex: 1 },
  navBtnBack: { flex: 1 },
  navBtnCreate: { flex: 2 },
  navBtnFull: { flex: 1 },
  navBtnContent: { height: 48 },
  createAccountLabel: {
    fontSize: 15,
    marginVertical: 0,
  },
});

export default observer(SignupScreen);

