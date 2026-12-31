import type { CountryCode } from 'libphonenumber-js';
import PhoneNumberInput from '../PhoneNumberInput';
import { pickDefaultPhoneCountry } from '../../utils/deviceDefaultCountry';
import { nationalDigitsToE164 } from '../../utils/phoneLoginUsername';
import { markSocialAddPhonePrompt } from '../../utils/phoneNumberRequiredEvents';
import { applyServerSignupDraftMobile, clearMobilePresignupDraft } from '../../services/signupDraftService';
import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useStore } from '../../stores/RootStore';
import {
  confirmSocialLinkOtp,
  finishSocialSignupNative,
  getAvailableNativeSocialProviders,
  signInWithAppleNative,
  signInWithGoogleNative,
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
}

export const MobileSocialAuthButtons: React.FC<MobileSocialAuthButtonsProps> = ({
  surface,
  intent,
  referralCode,
  businessActivities,
  presignup,
  draftId,
  disabled = false,
  onBeforeStart,
}) => {
  const { i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const { auth } = useStore();

  const [providers, setProviders] = useState<NativeSocialProviders>({
    google: false,
    apple: false,
  });
  const [busy, setBusy] = useState(false);
  const [addPhoneOpen, setAddPhoneOpen] = useState(false);
  const [addPhone, setAddPhone] = useState('');
  const [addPhoneCountry, setAddPhoneCountry] = useState<CountryCode>(() => pickDefaultPhoneCountry());
  const [error, setError] = useState<string | null>(null);
  const [pendingBiz, setPendingBiz] = useState<{ draftId: string; name: string } | null>(null);
  const [confirmState, setConfirmState] = useState<Extract<SocialAuthOutcome, { status: 'confirm_required' }> | null>(null);

  // Pending link / finish modals
  const [linkState, setLinkState] = useState<
    Extract<SocialAuthOutcome, { status: 'link_required' }> | null
  >(null);
  const [finishState, setFinishState] = useState<
    Extract<SocialAuthOutcome, { status: 'finish_required' }> | null
  >(null);
  const [manualLinkMode, setManualLinkMode] = useState(false);
  const [manualIdentifier, setManualIdentifier] = useState('');
  const [linkChannel, setLinkChannel] = useState<'email' | 'sms'>('email');
  const [linkCodeSent, setLinkCodeSent] = useState(false);
  const [linkCode, setLinkCode] = useState('');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [countryCode, setCountryCode] = useState('CM');
  const [persona, setPersona] = useState<'client' | 'business' | 'agent'>(presignup?.role ?? 'client');
  const [businessName, setBusinessName] = useState(presignup?.businessName ?? '');
  const [refCodeInput, setRefCodeInput] = useState(referralCode || presignup?.referralCode || '');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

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

  const handleOutcome = async (outcome: SocialAuthOutcome) => {
    if (outcome.status === 'signed_in') {
      if (outcome.promptAddPhone) markSocialAddPhonePrompt();
      await auth.applySocialSessionTokens({
        accessToken: outcome.accessToken,
        refreshToken: outcome.refreshToken,
        expiresIn: outcome.expiresIn,
        user: outcome.user,
      });
      setLinkState(null);
      setFinishState(null);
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
    if (outcome.status === 'confirm_required') {
      setConfirmState(outcome);
      setError(null);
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
    setFinishState(outcome);
    setFirstName(
      outcome.prefill.firstName || (outcome.prefill.name || '').split(' ')[0] || ''
    );
    setLastName(
      outcome.prefill.lastName ||
        (outcome.prefill.name || '').split(' ').slice(1).join(' ') ||
        ''
    );
    setRefCodeInput(outcome.referralCode || referralCode || '');
    setAcceptedTerms(false);
    setManualLinkMode(false);
    setError(null);
  };

  const handleStart = async (provider: 'google' | 'apple') => {
    setError(null);
    setBusy(true);
    try {
      const beforeRes = await onBeforeStart?.();
      if (beforeRes === null) return;
      const resolvedDraftId = typeof beforeRes === 'string' && beforeRes ? beforeRes : draftId;
      const outcome =
        provider === 'google'
          ? await signInWithGoogleNative({ intent, referralCode, surface, businessActivities, draftId: resolvedDraftId })
          : await signInWithAppleNative({ intent, referralCode, surface, businessActivities, draftId: resolvedDraftId });
      await handleOutcome(outcome);
    } catch (e: any) {
      setError(
        e?.message ||
          (isFr
            ? 'La connexion a échoué. Veuillez réessayer.'
            : 'Sign-in failed. Please try again.')
      );
    } finally {
      setBusy(false);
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
      setError(e?.message || 'Failed to send code');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmLink = async () => {
    const token = linkState?.linkToken || finishState?.finishToken;
    if (!token || linkCode.trim().length < 4) return;
    setError(null);
    setBusy(true);
    try {
      const signedIn = await confirmSocialLinkOtp({
        token,
        code: linkCode.trim(),
        channel: manualLinkMode ? undefined : linkChannel,
        identifier: manualLinkMode ? manualIdentifier.trim() : undefined,
      });
      await handleOutcome(signedIn);
    } catch (e: any) {
      setError(e?.message || 'Invalid code');
    } finally {
      setBusy(false);
    }
  };

  const handleFinish = async () => {
    if (!finishState) return;
    if (!firstName.trim()) {
      setError(isFr ? 'Veuillez entrer votre prénom.' : 'Please enter your first name.');
      return;
    }
    if (!acceptedTerms) {
      setError(
        isFr
          ? 'Veuillez accepter les conditions d’utilisation.'
          : 'Please accept the terms of service.'
      );
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const signedIn = await finishSocialSignupNative({
        finishToken: finishState.finishToken,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        countryCode: countryCode.trim().toUpperCase(),
        persona,
        intent,
        businessActivities:
          persona === 'business' && businessActivities?.length
            ? businessActivities
            : undefined,
        businessName: persona === 'business' ? businessName.trim() || undefined : undefined,
        referralCode: refCodeInput.trim() || undefined,
        acceptedTerms: true,
      });
      await handleOutcome(signedIn);
    } catch (e: any) {
      setError(e?.message || 'Could not complete sign-up');
    } finally {
      setBusy(false);
    }
  };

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
              {isFr ? 'Ajoutez votre numéro de téléphone' : 'Add your phone number'}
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
                  agentApi.users.setMyPhone({ phoneNumber: trimmed }).then(() => setAddPhoneOpen(false))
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
        visible={Boolean(linkState || manualLinkMode)}
        animationType="slide"
        transparent
        onRequestClose={() => {
          setLinkState(null);
          setManualLinkMode(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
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
                <TextInput
                  style={styles.input}
                  placeholder={isFr ? 'Code à 4 chiffres' : '4-digit code'}
                  value={linkCode}
                  onChangeText={(v) => setLinkCode(v.replace(/\D/g, '').slice(0, 8))}
                  keyboardType="number-pad"
                />
                <Pressable
                  style={[styles.btn, styles.primaryBtn]}
                  disabled={busy || linkCode.length < 4}
                  onPress={() => void handleConfirmLink()}
                >
                  <Text style={styles.primaryLabel}>
                    {isFr ? 'Confirmer et associer' : 'Confirm & link account'}
                  </Text>
                </Pressable>
              </>
            )}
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
          </View>
        </View>
      </Modal>

      {/* Finish Social Signup Modal (no phone asked here) */}
      <Modal
        visible={Boolean(finishState && !manualLinkMode)}
        animationType="slide"
        transparent
        onRequestClose={() => setFinishState(null)}
      >
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {isFr ? 'Finalisez votre inscription' : 'Finish setting up your account'}
            </Text>
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            <TextInput
              style={styles.input}
              placeholder={isFr ? 'Prénom' : 'First name'}
              value={firstName}
              onChangeText={setFirstName}
            />
            <TextInput
              style={styles.input}
              placeholder={isFr ? 'Nom' : 'Last name'}
              value={lastName}
              onChangeText={setLastName}
            />
            <TextInput
              style={styles.input}
              placeholder={isFr ? 'Code pays (ex. CM, GA, CA)' : 'Country code (e.g. CM, GA, CA)'}
              value={countryCode}
              onChangeText={(v) => setCountryCode(v.toUpperCase().slice(0, 2))}
              autoCapitalize="characters"
            />
            {!presignup && (
            <View style={styles.personaRow}>
              {(['client', 'business', 'agent'] as const).map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setPersona(p)}
                  style={[styles.personaChip, persona === p && styles.personaChipActive]}
                >
                  <Text style={persona === p ? styles.personaTextActive : styles.personaText}>
                    {p === 'client'
                      ? isFr ? 'Client' : 'Shop'
                      : p === 'business'
                      ? isFr ? 'Boutique' : 'Business'
                      : isFr ? 'Agent' : 'Agent'}
                  </Text>
                </Pressable>
              ))}
            </View>
            )}
            {persona === 'business' ? (
              <TextInput
                style={styles.input}
                placeholder={isFr ? 'Nom de la boutique' : 'Store name'}
                value={businessName}
                onChangeText={setBusinessName}
              />
            ) : null}
            <TextInput
              style={styles.input}
              placeholder={isFr ? 'Code de parrainage (optionnel)' : 'Referral code (optional)'}
              value={refCodeInput}
              onChangeText={setRefCodeInput}
            />
            <Pressable
              style={styles.termsRow}
              onPress={() => setAcceptedTerms((v) => !v)}
            >
              <MaterialCommunityIcons
                name={acceptedTerms ? 'checkbox-marked' : 'checkbox-blank-outline'}
                size={22}
                color="#0A4FB5"
              />
              <Text style={styles.termsText}>
                {isFr
                  ? 'J’accepte les conditions d’utilisation.'
                  : 'I accept the Terms of Service.'}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.btn, styles.primaryBtn]}
              disabled={busy}
              onPress={() => void handleFinish()}
            >
              <Text style={styles.primaryLabel}>
                {isFr ? 'Créer mon compte' : 'Create my account'}
              </Text>
            </Pressable>
            <Pressable
              style={styles.cancelBtn}
              onPress={() => {
                setManualLinkMode(true);
                setLinkCodeSent(false);
                setError(null);
              }}
            >
              <Text style={styles.linkText}>
                {isFr
                  ? 'Vous avez déjà un compte ? Connectez-vous pour l’associer'
                  : 'Already have an account? Log in to link'}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </Modal>
    
      <Modal visible={pendingBiz !== null} animationType="slide" transparent>
        <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: '700', marginBottom: 8 }}>
              {isFr
                ? 'Ajouter ' + (pendingBiz?.name || '') + ' à votre compte ?'
                : 'Add ' + (pendingBiz?.name || '') + ' to your account?'}
            </Text>
            <Text style={{ color: '#4B5563', marginBottom: 16 }}>
              {isFr
                ? 'Vous êtes connecté. Souhaitez-vous ajouter ce commerce à votre compte existant ?'
                : 'You are signed in. Would you like to add this business to your existing account?'}
            </Text>
            <Pressable
              onPress={async () => {
                if (!pendingBiz) return;
                setBusy(true);
                try {
                  await applyServerSignupDraftMobile(pendingBiz.draftId);
                  setPendingBiz(null);
                } catch (e: any) {
                  setError(e?.message || 'Failed to add business');
                } finally {
                  setBusy(false);
                }
              }}
              style={{ backgroundColor: '#2563EB', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginBottom: 8 }}
            >
              <Text style={{ color: '#fff', fontWeight: '700' }}>
                {isFr ? 'Ajouter le commerce' : 'Add business'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setPendingBiz(null)}
              style={{ borderRadius: 10, paddingVertical: 10, alignItems: 'center' }}
            >
              <Text style={{ color: '#4B5563', fontWeight: '600' }}>
                {isFr ? 'Pas maintenant' : 'Not now'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={confirmState !== null} animationType="slide" transparent>
        <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: '700', marginBottom: 8 }}>
              {isFr ? 'Nouveau sur Rendasua ?' : 'New to Rendasua?'}
            </Text>
            <Text style={{ color: '#4B5563', marginBottom: 16 }}>
              {isFr
                ? 'Créer votre compte avec ' + (confirmState?.prefill?.email || confirmState?.provider || '')
                : 'Create your account as ' + (confirmState?.prefill?.email || confirmState?.provider || '')}
            </Text>
            <Pressable
              onPress={() => {
                if (!confirmState) return;
                const next = confirmState;
                setConfirmState(null);
                setFinishState({
                  status: 'finish_required',
                  provider: next.provider,
                  finishToken: next.finishToken,
                  prefill: next.prefill,
                });
                setFirstName(next.prefill.firstName || (next.prefill.name || '').split(' ')[0] || '');
                setLastName(next.prefill.lastName || (next.prefill.name || '').split(' ').slice(1).join(' ') || '');
                setAcceptedTerms(false);
                setManualLinkMode(false);
              }}
              style={{ backgroundColor: '#2563EB', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginBottom: 8 }}
            >
              <Text style={{ color: '#fff', fontWeight: '700' }}>
                {isFr ? 'Continuer' : 'Continue'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (!confirmState) return;
                const next = confirmState;
                setConfirmState(null);
                setFinishState({
                  status: 'finish_required',
                  provider: next.provider,
                  finishToken: next.finishToken,
                  prefill: next.prefill,
                });
                setManualLinkMode(true);
              }}
              style={{ borderRadius: 10, paddingVertical: 10, alignItems: 'center' }}
            >
              <Text style={{ color: '#2563EB', fontWeight: '600' }}>
                {isFr
                  ? 'J’ai déjà un compte avec mon téléphone'
                  : 'I already have an account with my phone'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
</View>
  );
};

const styles = StyleSheet.create({
  container: { width: '100%', gap: 10, marginBottom: 12 },
  btn: {
    height: 48,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleBtn: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D1D5DB' },
  googleLabel: { color: '#111827', fontWeight: '600', fontSize: 15 },
  appleBtn: { backgroundColor: '#111111' },
  appleLabel: { color: '#FFFFFF', fontWeight: '600', fontSize: 15 },
  primaryBtn: { backgroundColor: '#0A4FB5', marginTop: 8 },
  primaryLabel: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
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
  termsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  termsText: { flex: 1, fontSize: 13, color: '#334155' },
  cancelBtn: { alignItems: 'center', paddingVertical: 10 },
  cancelLabel: { color: '#64748B', fontWeight: '600' },
  linkText: { color: '#0A4FB5', fontWeight: '600', textAlign: 'center', fontSize: 13 },
});

