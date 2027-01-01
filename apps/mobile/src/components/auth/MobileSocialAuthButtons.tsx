import type { CountryCode } from 'libphonenumber-js';
import { OtpInput } from '../OtpInput';
import { formatOtpDestination } from '../../utils/otpDestination';
import { getEnv } from '../../config/auth0';
import PhoneNumberInput from '../PhoneNumberInput';
import {
  pickDefaultPhoneCountry,
  tryResolveDeviceCountryCode,
} from '../../utils/deviceDefaultCountry';
import { nationalDigitsToE164 } from '../../utils/phoneLoginUsername';
import {
  finishSocialAddPhonePrompt,
  markSocialAddPhonePrompt,
  prepareSocialAddPhonePrompt,
} from '../../utils/phoneNumberRequiredEvents';
import React, { useEffect, useRef, useState } from 'react';
import { socialSignInTransition } from '../../utils/socialSignInTransition';
import { SocialSigningInOverlay } from './SocialSigningInOverlay';
import { SocialSignupPage } from './SocialSignupPage';
import {
  SIGNUP_COUNTRIES,
  initialSignupCountry,
} from '../signup/SignupCountryPicker';
import type { SocialSignupState } from '../../utils/socialSignup';
import {
  socialSignupCopy,
  socialSignupNames,
  validateSocialSignup,
} from '../../utils/socialSignup';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useStore } from '../../stores/RootStore';
import {
  isSocialCancellation,
  reportLoginError,
} from '../../utils/friendlyLoginError';
import {
  confirmSocialLinkOtp,
  finishSocialSignupNative,
  getAvailableNativeSocialProviders,
  signInWithAppleNative,
  signInWithGoogleNative,
  signOutPendingSocialIdentity,
  startSocialLinkOtp,
  type NativeSocialProviders,
  type SocialAuthOutcome,
} from '../../services/socialAuthService';

export interface MobileSocialAuthButtonsProps {
  surface: 'login' | 'signup';
  intent?: string;
  referralCode?: string;
  /** Business activities chosen before signup (store, restaurant, rentals). */
  businessActivities?: string[];
  /** Choices made before signup, used to prefill and skip the role question. */
  presignup?: {
    role: 'client' | 'business' | 'agent';
    activities: string[];
    businessName: string;
    referralCode: string;
  };
  draftId?: string;
  disabled?: boolean;
  /** Runs before the provider sheet. Return null to cancel, or a draftId string to attach. */
  onBeforeStart?: () => void | string | null | Promise<void | string | null>;
  /** Called after cancelling a pending social signup, to return to Login. */
  onCancel?: () => void;
  onErrorChange?: (visible: boolean) => void;
  /** Checkout already identifies this user as a shopper. */
  continueAsShopper?: boolean;
}

export const MobileSocialAuthButtons: React.FC<
  MobileSocialAuthButtonsProps
> = ({
  surface,
  intent,
  referralCode,
  businessActivities,
  presignup,
  draftId,
  disabled = false,
  onBeforeStart,
  onErrorChange,
  onCancel,
  continueAsShopper = false,
}) => {
  const { i18n } = useTranslation();
  const copy = socialSignupCopy(i18n?.language);
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const { auth } = useStore();

  const [providers, setProviders] = useState<NativeSocialProviders>({
    google: false,
    apple: false,
  });
  const [busy, setBusy] = useState(false);
  const attemptRef = useRef(0);
  const [addPhoneOpen, setAddPhoneOpen] = useState(false);
  const [addPhone, setAddPhone] = useState('');
  const [addPhoneCountry, setAddPhoneCountry] = useState<CountryCode>(() =>
    pickDefaultPhoneCountry()
  );
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    onErrorChange?.(Boolean(error));
    return () => onErrorChange?.(false);
  }, [error, onErrorChange]);

  // Pending link / finish modals
  const [linkState, setLinkState] = useState<Extract<
    SocialAuthOutcome,
    { status: 'link_required' }
  > | null>(null);
  const [finishState, setFinishState] = useState<Extract<
    SocialAuthOutcome,
    { status: 'finish_required' }
  > | null>(null);
  const [manualLinkMode, setManualLinkMode] = useState(false);
  const [manualIdentifier, setManualIdentifier] = useState('');
  const [linkChannel, setLinkChannel] = useState<'email' | 'sms'>('email');
  const [linkCodeSent, setLinkCodeSent] = useState(false);
  const [linkCode, setLinkCode] = useState('');
  const linkConfirmRef = useRef(false);
  const linkOtpLength = getEnv().auth0Config.otpLength;

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [countryCode, setCountryCode] = useState(() =>
    initialSignupCountry(tryResolveDeviceCountryCode())
  );
  const [refCodeInput, setRefCodeInput] = useState(
    referralCode || presignup?.referralCode || ''
  );
  const finishingRef = useRef(false);
  const cancellingRef = useRef(false);

  useEffect(() => {
    let active = true;
    void getAvailableNativeSocialProviders().then((res) => {
      if (active) setProviders(res);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!providers.google && !providers.apple) {
    return null;
  }

  const createSocialAttempt = (retry: () => void) => {
    const attempt = ++attemptRef.current;
    let transition = null as number | null;
    const current = () => attemptRef.current === attempt;
    const show = () => {
      if (!current()) return;
      transition = socialSignInTransition.begin(retry, () => {
        if (current()) attemptRef.current++;
        setBusy(false);
      });
    };
    const hide = () => {
      if (transition !== null) socialSignInTransition.end(transition);
    };
    return {
      current,
      show,
      hide,
      complete: async (
        outcome: SocialAuthOutcome,
        isNewAccount = false,
        onboarding?: Omit<SocialSignupState, 'userId'>
      ) => {
        if (!current()) return;
        if (outcome.status !== 'signed_in') {
          hide();
          await handleOutcome(outcome, isNewAccount);
          return;
        }
        if (transition === null) show();
        await handleOutcome(outcome, isNewAccount, onboarding);
        if (!auth.isAuthenticated) hide();
      },
      finish: () => {
        if (current()) setBusy(false);
      },
    };
  };

  const handleOutcome = async (
    outcome: SocialAuthOutcome,
    isNewAccount = false,
    onboarding?: Omit<SocialSignupState, 'userId'>
  ) => {
    if (outcome.status === 'signed_in') {
      // Show the optional prompt only after the session is applied, so it does
      // not overlap the signup modal and the switch to authenticated screens.
      const wantsPhonePrompt = Boolean(outcome.promptAddPhone && !onboarding);
      if (wantsPhonePrompt) prepareSocialAddPhonePrompt();
      let applied = false;
      try {
        applied = await auth.applySocialSessionTokens({
          accessToken: outcome.accessToken,
          refreshToken: outcome.refreshToken,
          idToken: outcome.idToken,
          expiresIn: outcome.expiresIn,
          user: outcome.user,
          pendingDraftId: outcome.pendingDraftId,
          pendingBusinessName: outcome.pendingBusinessName,
          fromLogin: surface === 'login',
          isNewAccount: isNewAccount || outcome.isNewAccount === true,
          needsBusinessOnboarding: outcome.needsBusinessOnboarding === true,
          welcomeBack: outcome.welcomeBack === true,
          ...(onboarding
            ? {
                socialOnboarding: {
                  ...onboarding,
                  promptAddPhone: Boolean(outcome.promptAddPhone),
                },
              }
            : {}),
        });
      } finally {
        if (wantsPhonePrompt) {
          // The session may already be active if a later persistence step fails.
          if (auth.isAuthenticated) markSocialAddPhonePrompt();
          else finishSocialAddPhonePrompt();
        }
      }

      setLinkState(null);
      setFinishState(null);
      setManualLinkMode(false);
      return;
    }
    if (outcome.status === 'email_mismatch') {
      setError(
        isFr
          ? 'L’e-mail de votre fournisseur diffère de celui saisi. Réessayez avec le même e-mail.'
          : 'Your provider email differs from the email you entered. Please choose which email to use.'
      );
      return;
    }
    if (outcome.status === 'link_required') {
      setLinkState(outcome);
      setLinkChannel(outcome.availableChannels[0] || 'email');
      setLinkCodeSent(false);
      setLinkCode('');
      setError(null);
      return;
    }
    const names = socialSignupNames(outcome.prefill);
    setFinishState(
      outcome.status === 'confirm_required'
        ? {
            status: 'finish_required',
            provider: outcome.provider,
            finishToken: outcome.finishToken,
            prefill: outcome.prefill,
          }
        : outcome
    );
    setFirstName(names.firstName);
    setLastName(names.lastName);
    setCountryCode(initialSignupCountry(tryResolveDeviceCountryCode()));
    setRefCodeInput(
      (outcome.status === 'finish_required'
        ? outcome.referralCode
        : undefined) ||
        referralCode ||
        presignup?.referralCode ||
        ''
    );
    setManualLinkMode(false);
    setManualIdentifier('');
    setLinkCodeSent(false);
    setLinkCode('');
    setError(null);
  };

  const handleStart = async (provider: 'google' | 'apple') => {
    setError(null);
    if (surface === 'login') {
      auth.clearError?.();
      onErrorChange?.(false);
    }
    setBusy(true);
    const attempt = createSocialAttempt(() => void handleStart(provider));
    try {
      const beforeRes = await onBeforeStart?.();
      if (beforeRes === null) return;
      const resolvedDraftId =
        typeof beforeRes === 'string' && beforeRes ? beforeRes : draftId;
      const outcome =
        provider === 'google'
          ? await signInWithGoogleNative({
              intent,
              referralCode,
              surface,
              businessActivities,
              draftId: resolvedDraftId,
              onProviderSuccess: attempt.show,
            })
          : await signInWithAppleNative({
              intent,
              referralCode,
              surface,
              businessActivities,
              draftId: resolvedDraftId,
              onProviderSuccess: attempt.show,
            });
      await attempt.complete(outcome);
    } catch (e: any) {
      if (!attempt.current()) return;
      attempt.hide();
      if (isSocialCancellation(e)) {
        setError(null);
      } else {
        setError(reportLoginError(e, Boolean(isFr), 'signin'));
        if (surface === 'login') onErrorChange?.(true);
      }
    } finally {
      attempt.finish();
    }
  };

  const handleSendLinkCode = async () => {
    const token = linkState?.linkToken || finishState?.finishToken;
    if (!token) return;
    setError(null);
    setBusy(true);
    try {
      await startSocialLinkOtp({
        token,
        channel: manualLinkMode ? undefined : linkChannel,
        identifier: manualLinkMode ? manualIdentifier.trim() : undefined,
      });
      setLinkCodeSent(true);
    } catch (e: any) {
      setError(reportLoginError(e, Boolean(isFr), 'send'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmLink = async (submittedCode: string = linkCode) => {
    if (linkConfirmRef.current) return;
    const token = linkState?.linkToken || finishState?.finishToken;
    if (!token || submittedCode.trim().length !== linkOtpLength) return;
    linkConfirmRef.current = true;
    setError(null);
    setBusy(true);
    const attempt = createSocialAttempt(
      () => void handleConfirmLink(submittedCode)
    );
    attempt.show();
    try {
      const signedIn = await confirmSocialLinkOtp({
        token,
        code: submittedCode.trim(),
        channel: manualLinkMode ? undefined : linkChannel,
        identifier: manualLinkMode ? manualIdentifier.trim() : undefined,
      });
      await attempt.complete(signedIn);
    } catch (e: any) {
      if (!attempt.current()) return;
      attempt.hide();
      setError(reportLoginError(e, Boolean(isFr), 'link'));
    } finally {
      linkConfirmRef.current = false;
      attempt.finish();
    }
  };

  const handleFinish = async () => {
    if (!finishState || finishingRef.current) return;
    const invalid = validateSocialSignup(
      { firstName, country: countryCode, acceptedTerms: true },
      SIGNUP_COUNTRIES.map((c) => c.code)
    );
    if (invalid) {
      setError(
        invalid === 'firstName'
          ? copy.firstNameRequired
          : invalid === 'country'
          ? copy.countryRequired
          : copy.termsRequired
      );
      return;
    }
    finishingRef.current = true;
    setError(null);
    setBusy(true);
    const attempt = createSocialAttempt(() => void handleFinish());
    attempt.show();
    const persona = presignup?.role ?? 'client';
    const chooseRoleAfter = !presignup && !continueAsShopper;
    try {
      const signedIn = await finishSocialSignupNative({
        finishToken: finishState.finishToken,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        countryCode,
        persona,
        intent,
        businessActivities:
          persona === 'business' && businessActivities?.length
            ? businessActivities
            : undefined,
        businessName:
          persona === 'business'
            ? presignup?.businessName.trim() || undefined
            : undefined,
        referralCode: refCodeInput.trim() || undefined,
        acceptedTerms: true,
      });
      await attempt.complete(
        signedIn,
        true,
        chooseRoleAfter
          ? {
              country: countryCode,
              referralCode: refCodeInput.trim() || undefined,
            }
          : undefined
      );
    } catch (e: any) {
      if (!attempt.current()) return;
      attempt.hide();
      setError(reportLoginError(e, Boolean(isFr), 'finish'));
    } finally {
      finishingRef.current = false;
      attempt.finish();
    }
  };

  const handleCancelSignup = async () => {
    if (!finishState || finishingRef.current) return;
    if (cancellingRef.current) return;
    cancellingRef.current = true;
    const provider = finishState.provider;
    attemptRef.current++;
    setFinishState(null);
    setManualLinkMode(false);
    setManualIdentifier('');
    setLinkCodeSent(false);
    setLinkCode('');
    setFirstName('');
    setLastName('');
    setRefCodeInput('');
    setError(null);
    setBusy(true);
    try {
      await signOutPendingSocialIdentity(provider);
      onCancel?.();
    } finally {
      cancellingRef.current = false;
      setBusy(false);
    }
  };

  const linkInner = (
    <>
      <Text style={styles.modalTitle}>
        {manualLinkMode
          ? isFr
            ? 'Associer à votre compte existant'
            : 'Link to your existing account'
          : isFr
          ? 'Cet e-mail a déjà un compte'
          : 'This email already has an account'}
      </Text>
      <Text style={styles.modalSub}>
        {isFr
          ? 'Pour votre sécurité, entrez un code de vérification pour associer votre compte.'
          : 'For your security, enter a verification code to link your account.'}
      </Text>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {manualLinkMode ? (
        <TextInput
          style={styles.input}
          placeholder={isFr ? 'E-mail ou téléphone' : 'Email or phone'}
          value={manualIdentifier}
          onChangeText={setManualIdentifier}
          autoCapitalize="none"
        />
      ) : null}
      {!linkCodeSent ? (
        <Pressable
          style={[styles.btn, styles.primaryBtn]}
          disabled={busy}
          onPress={() => void handleSendLinkCode()}
        >
          <Text style={styles.primaryLabel}>
            {isFr ? 'Envoyer le code' : 'Send verification code'}
          </Text>
        </Pressable>
      ) : (
        <>
          {manualLinkMode && manualIdentifier.trim() ? (
            <Text style={styles.modalSub}>
              {isFr ? 'Code envoyé à ' : 'Code sent to '}
              {formatOtpDestination(manualIdentifier, countryCode)}
            </Text>
          ) : null}
          <OtpInput
            length={linkOtpLength}
            value={linkCode}
            onChange={(v) => {
              setLinkCode(v);
              setError(null);
            }}
            onComplete={(v) => void handleConfirmLink(v)}
            disabled={busy}
            hasError={!!error}
            autoFocus
          />
          <Pressable
            style={[styles.btn, styles.primaryBtn]}
            disabled={busy || linkCode.length !== linkOtpLength}
            onPress={() => void handleConfirmLink()}
          >
            <Text style={styles.primaryLabel}>
              {isFr ? 'Confirmer et associer' : 'Confirm & link account'}
            </Text>
          </Pressable>
        </>
      )}
      {linkState ? (
        <Pressable
          style={styles.cancelBtn}
          onPress={() => {
            setLinkState(null);
            setManualLinkMode(false);
            setLinkCodeSent(false);
          }}
        >
          <Text style={styles.cancelLabel}>{isFr ? 'Annuler' : 'Cancel'}</Text>
        </Pressable>
      ) : null}
    </>
  );
  const linkContent = <View style={styles.modalCard}>{linkInner}</View>;

  return (
    <View style={styles.container}>
      {error && !linkState && !finishState ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : null}

      {providers.google ? (
        <Pressable
          accessibilityRole="button"
          disabled={disabled || busy}
          onPress={() => void handleStart('google')}
          style={[styles.btn, styles.googleBtn]}
        >
          <MaterialCommunityIcons name="google" size={20} color="#111827" />
          <Text style={styles.googleLabel}>
            {isFr ? 'Continuer avec Google' : 'Continue with Google'}
          </Text>
        </Pressable>
      ) : null}

      {Platform.OS === 'ios' && providers.apple ? (
        <Pressable
          accessibilityRole="button"
          disabled={disabled || busy}
          onPress={() => void handleStart('apple')}
          style={[styles.btn, styles.appleBtn]}
        >
          <MaterialCommunityIcons name="apple" size={20} color="#FFFFFF" />
          <Text style={styles.appleLabel}>
            {isFr ? 'Continuer avec Apple' : 'Continue with Apple'}
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>{isFr ? 'ou' : 'or'}</Text>
        <View style={styles.dividerLine} />
      </View>

      <Modal
        visible={addPhoneOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setAddPhoneOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {isFr
                ? 'Ajoutez votre numéro de téléphone'
                : 'Add your phone number'}
            </Text>
            <Text style={styles.modalSub}>
              {isFr
                ? 'Facultatif. Votre numéro sert aux mises à jour de commande. Vous pouvez passer cette étape.'
                : 'Optional. Your number is used for order updates. You can skip this step.'}
            </Text>
            <PhoneNumberInput
              countryIso={addPhoneCountry}
              nationalDigits={addPhone}
              onCountryIsoChange={setAddPhoneCountry}
              onNationalDigitsChange={setAddPhone}
            />
            <Pressable onPress={() => setAddPhoneOpen(false)}>
              <Text>{isFr ? 'Passer' : 'Skip'}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const trimmed = nationalDigitsToE164(addPhoneCountry, addPhone);
                if (!trimmed) return;
                void import('../../services/agentApi').then(({ agentApi }) =>
                  agentApi.users
                    .setMyPhone({ phoneNumber: trimmed })
                    .then(() => setAddPhoneOpen(false))
                );
              }}
            >
              <Text>{isFr ? 'Enregistrer' : 'Save'}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Account Linking Modal (OTP-gated — never auto-links) */}
      <Modal
        visible={Boolean(linkState)}
        animationType="slide"
        transparent
        onRequestClose={() => {
          setLinkState(null);
          setManualLinkMode(false);
        }}
      >
        <SafeModalFrame>
          {linkContent}
          <SocialSigningInOverlay />
        </SafeModalFrame>
      </Modal>

      <SocialSignupPage
        visible={Boolean(finishState)}
        email={finishState?.prefill.email}
        firstName={firstName}
        lastName={lastName}
        country={countryCode}
        busy={busy}
        error={error}
        onFirstName={setFirstName}
        onLastName={setLastName}
        onCountry={setCountryCode}
        onCreate={() => void handleFinish()}
        onLink={() => {
          setManualLinkMode(true);
          setLinkCodeSent(false);
          setLinkCode('');
          setError(null);
        }}
        onCancel={() => void handleCancelSignup()}
        linking={manualLinkMode}
        onBackFromLink={() => {
          if (busy) return;
          setManualLinkMode(false);
          setLinkCodeSent(false);
          setLinkCode('');
          setError(null);
        }}
        linkContent={<View style={styles.linkedPage}>{linkInner}</View>}
      />
    </View>
  );
};

function SafeModalFrame({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.modalBackdrop,
        {
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 20,
        },
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  linkedPage: { paddingTop: 8, gap: 10 },
  container: { width: '100%', gap: 10, marginBottom: 12 },
  btn: {
    height: 48,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  googleLabel: { color: '#111827', fontWeight: '600', fontSize: 15 },
  appleBtn: { backgroundColor: '#111111' },
  appleLabel: { color: '#FFFFFF', fontWeight: '600', fontSize: 15 },
  primaryBtn: { backgroundColor: '#0A4FB5', marginTop: 8 },
  primaryLabel: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 4,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#E5E7EB' },
  dividerText: { color: '#6B7280', fontSize: 13 },
  errorText: { color: '#B91C1C', fontSize: 13, marginBottom: 4 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    gap: 10,
  },
  modalTitle: { fontSize: 19, fontWeight: '700', color: '#0F172A' },
  modalSub: { fontSize: 14, color: '#475569' },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 15,
  },
  personaRow: { flexDirection: 'row', gap: 8 },
  personaChip: {
    flex: 1,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  personaChipActive: { backgroundColor: '#0A4FB5', borderColor: '#0A4FB5' },
  personaText: { color: '#334155', fontWeight: '600' },
  personaTextActive: { color: '#FFFFFF', fontWeight: '700' },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  termsText: { flex: 1, fontSize: 13, color: '#334155' },
  cancelBtn: { alignItems: 'center', paddingVertical: 10 },
  cancelLabel: { color: '#64748B', fontWeight: '600' },
  linkText: {
    color: '#0A4FB5',
    fontWeight: '600',
    textAlign: 'center',
    fontSize: 13,
  },
});
