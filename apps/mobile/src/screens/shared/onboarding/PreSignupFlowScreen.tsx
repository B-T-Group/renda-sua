import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button, Icon, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import SignupErrorBoundary from '../../../components/common/SignupErrorBoundary';
import { MobileSocialAuthButtons } from '../../../components/auth/MobileSocialAuthButtons';
import { useStore } from '../../../stores/RootStore';
import {
  clearMobilePresignupDraft,
  completeManualSignupDraftMobile,
  fetchMobileBusinessOnboardingStatus,
  identifyManualSignupMobile,
  saveMobilePresignupDraft,
  saveServerSignupDraftMobile,
  trackMobilePresignupSync,
  verifyExistingLoginOtpMobile,
  verifyManualSignupCodeMobile,
} from '../../../services/signupDraftService';
import { tryResolveDeviceCountryCode } from '../../../utils/deviceDefaultCountry';
import { SignupConsentNotice } from '../../../components/signup/SignupConsentNotice';
import {
  SignupCountryPicker,
  initialSignupCountry,
} from '../../../components/signup/SignupCountryPicker';

export type BusinessActivity = 'store' | 'restaurant' | 'rentals';
export type PresignupRole = 'client' | 'business' | 'agent';

type Stage = 'account' | 'manualIdentifier' | 'manualCode' | 'manualName';

type Props = {
  role: PresignupRole;
  initialStage?: 'activities' | 'businessName' | 'account';
  initialActivities?: BusinessActivity[];
  onBackToChooser: () => void;
  onLogin: () => void;
};

export function intentForPresignup(role: PresignupRole, activities: BusinessActivity[]): string {
  if (role === 'client') return 'client';
  if (role === 'agent') return 'agent';
  if (activities.length === 1 && activities[0] === 'restaurant') return 'business_restaurant';
  if (activities.length === 1 && activities[0] === 'rentals') return 'business_rent';
  return 'business_sell';
}

function PreSignupFlowContent({
  role,
  initialActivities = [],
  onBackToChooser,
  onLogin,
}: Props) {
  const { t, i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const { auth } = useStore();
  const seller = role === 'business';

  const [stage, setStage] = useState<Stage>('account');
  const [manualIdentifier, setManualIdentifier] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [manualFirstName, setManualFirstName] = useState('');
  const [manualLastName, setManualLastName] = useState('');
  const [manualMode, setManualMode] = useState<'new_account' | 'existing_account'>('new_account');
  const [manualFlowId, setManualFlowId] = useState<string | null>(null);
  const [manualAttemptId, setManualAttemptId] = useState<string | null>(null);
  const [manualBusy, setManualBusy] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [activities] = useState<BusinessActivity[]>(initialActivities);
  const businessName = '';
  const [country, setCountry] = useState(() => initialSignupCountry(tryResolveDeviceCountryCode()));
  const [referralCode, setReferralCode] = useState('');
  const [referralOpen, setReferralOpen] = useState(false);
  const [countryError, setCountryError] = useState(false);
  const [draftId, setDraftId] = useState<string | undefined>(undefined);
  const latestDraftId = useRef<string | undefined>(undefined);


  const completingRef = useRef(false);

  const syncDraftNow = useCallback(
    async (overrideAcceptedTerms?: boolean): Promise<string | undefined> => {
      if (!country) return undefined;
      const terms = overrideAcceptedTerms ?? false;
      const cleanRef = referralCode.trim();
      await saveMobilePresignupDraft({
        role,
        activities: seller ? activities : [],
        businessName: '',
        referralCode: cleanRef,
        country: country.toUpperCase(),
        acceptedTerms: terms,
        draftId: latestDraftId.current ?? draftId,
      }).catch(() => undefined);
      try {
        const res = await saveServerSignupDraftMobile({
          draftId: latestDraftId.current ?? draftId,
          persona: role,
          country: country.toUpperCase(),
          language: isFr ? 'fr' : 'en',
          activities: seller && activities.length > 0 ? activities : undefined,
          referralCode: cleanRef || undefined,
          acceptedTerms: terms,
        });
        if (res.draftId) {
          latestDraftId.current = res.draftId;
          setDraftId(res.draftId);
          await saveMobilePresignupDraft({
            role,
            activities: seller ? activities : [],
            businessName: '',
            referralCode: cleanRef,
            country: country.toUpperCase(),
            acceptedTerms: terms,
            draftId: res.draftId,
          }).catch(() => undefined);
          return res.draftId;
        }
        return latestDraftId.current ?? draftId;
      } catch (err: unknown) {
        setManualError(
          (err as Error)?.message ||
            (isFr
              ? 'Impossible d’enregistrer votre session d’inscription. Réessayez.'
              : 'Could not save your signup session. Please try again.')
        );
        return undefined;
      }
    },
    [activities, country, draftId, isFr, referralCode, role, seller]
  );

  const goBack = useCallback(() => {
    if (completingRef.current || manualBusy) return;
    setManualError(null);
    if (stage === 'manualName') return setStage('manualCode');
    if (stage === 'manualCode') return setStage('manualIdentifier');
    if (stage === 'manualIdentifier') return setStage('account');
    if (stage === 'account') return onBackToChooser();
    return onBackToChooser();
  }, [manualBusy, onBackToChooser, stage]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => sub.remove();
  }, [goBack]);

  const syncDraft = useCallback(
    (overrideAcceptedTerms?: boolean) =>
      trackMobilePresignupSync(syncDraftNow(overrideAcceptedTerms)),
    [syncDraftNow]
  );

  const progress = {
    step: 1,
    total: seller ? 4 : role === 'agent' ? 2 : 1,
  };

  const titleStyle = {
    fontSize: typography.h1.fontSize,
    lineHeight: typography.h1.lineHeight,
    fontWeight: '700' as const,
    color: colors.text.primary,
    marginBottom: spacing.xs,
  };

  const countryPicker = (
    <View>
      <SignupCountryPicker
        value={country}
        onChange={(code) => {
          setCountry(code);
          setCountryError(false);
        }}
        error={countryError}
      />
      {countryError ? (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {isFr ? 'Sélectionnez votre pays pour continuer.' : 'Select your country to continue.'}
        </Text>
      ) : null}
    </View>
  );

  const referralDisclosure = (
    <View style={{ marginTop: 14 }}>
      {referralOpen ? (
        <TextInput
          value={referralCode}
          onChangeText={(v) => setReferralCode(v.toUpperCase().slice(0, 6))}
          placeholder={t('presignup.referralLabel', 'Referral code (optional)')}
          placeholderTextColor={colors.text.secondary}
          autoCapitalize="characters"
          maxLength={6}
          style={[
            styles.input,
            { backgroundColor: colors.surface, borderColor: colors.divider, color: colors.text.primary },
          ]}
        />
      ) : (
        <Pressable onPress={() => setReferralOpen(true)}>
          <Text style={{ color: colors.primary.main, fontWeight: '600' }}>
            {t('presignup.haveReferral', 'Have a referral code?')}
          </Text>
        </Pressable>
      )}
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.pageBackground }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={{
          paddingTop: insets.top + spacing.sm,
          paddingHorizontal: spacing.md,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Pressable onPress={goBack} accessibilityLabel={t('common.back', 'Back')} style={{ padding: 8 }}>
          <Icon source="arrow-left" size={24} color={colors.text.primary} />
        </Pressable>
        <Text style={{ color: colors.text.secondary, fontWeight: '600' }}>
          {t('presignup.stepOf', 'Step {{current}} of {{total}}', { current: progress.step, total: progress.total })}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}
        keyboardShouldPersistTaps="handled"
      >
        {stage === 'account' && (
          <View testID="presignup-account-step">
            <Text accessibilityRole="header" style={titleStyle}>
              {t('presignup.accountTitle', 'Create your account')}
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {t('presignup.accountSubtitle', 'Choose the easiest way for you.')}
            </Text>

            {countryPicker}

            <MobileSocialAuthButtons
              surface="signup"
              intent={intentForPresignup(role, activities)}
              businessActivities={seller ? activities : undefined}
              referralCode={referralCode.trim() || undefined}
              draftId={draftId}
              presignup={{
                role,
                activities,
                businessName: businessName.trim(),
                referralCode: referralCode.trim(),
              }}
              onCancel={() => onLogin()}
              onBeforeStart={async () => {
                setManualError(null);
                if (!country) {
                  setCountryError(true);
                  return null;
                }
                const id = await syncDraft(true);
                return id ?? null;
              }}
            />

            {manualError ? (
              <Text accessibilityRole="alert" style={styles.errorText} testID="presignup-manual-error">
                {manualError}
              </Text>
            ) : null}

            <Button
              mode="outlined"
              icon="email-outline"
              onPress={async () => {
                setManualError(null);
                if (!country) {
                  setCountryError(true);
                  return;
                }
                const id = await syncDraft(true);
                if (!id) return;
                setStage('manualIdentifier');
              }}
              style={{ marginTop: 10 }}
              testID="presignup-email-phone"
            >
              {t('presignup.emailPhone', 'Continue with email or phone')}
            </Button>

            <SignupConsentNotice />

            {referralDisclosure}

            <Pressable onPress={onLogin} style={{ marginTop: 24, alignItems: 'center' }}>
              <Text style={{ color: colors.text.secondary }}>
                {t('presignup.haveAccount', 'Already have an account?')}{' '}
                <Text style={{ color: colors.primary.main, fontWeight: '700' }}>
                  {t('presignup.logIn', 'Log in')}
                </Text>
              </Text>
            </Pressable>
          </View>
        )}
        {stage === 'manualIdentifier' && (
          <View testID="presignup-manual-identifier-step">
            <Text accessibilityRole="header" style={titleStyle}>
              {isFr ? 'E-mail ou téléphone' : 'Email or phone'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {isFr
                ? 'Nous vous enverrons un code à usage unique.'
                : 'We will send you a one-time verification code.'}
            </Text>
            {manualError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {manualError}
              </Text>
            ) : null}
            <TextInput
              value={manualIdentifier}
              onChangeText={(v) => {
                setManualIdentifier(v);
                setManualError(null);
              }}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder={isFr ? 'E-mail ou numéro de téléphone' : 'Email or phone number'}
              placeholderTextColor={colors.text.secondary}
              testID="presignup-manual-identifier"
              style={[
                styles.input,
                { backgroundColor: colors.surface, borderColor: colors.divider, color: colors.text.primary },
              ]}
            />
            <Button
              mode="contained"
              loading={manualBusy}
              disabled={manualBusy || !manualIdentifier.trim()}
              onPress={async () => {
                const trimmed = manualIdentifier.trim();
                if (!trimmed) return;
                setManualBusy(true);
                setManualError(null);
                try {
                  const id = latestDraftId.current ?? draftId ?? (await syncDraft(true));
                  if (!id) return;
                  const res = await identifyManualSignupMobile(trimmed, id);
                  setManualMode(res.status);
                  setManualFlowId(res.flowId ?? null);
                  setManualAttemptId(res.attemptId ?? null);
                  setManualCode('');
                  setStage('manualCode');
                } catch (err: unknown) {
                  setManualError(
                    (err as Error)?.message ||
                      (isFr ? 'Impossible d’envoyer le code.' : 'Could not send verification code.')
                  );
                } finally {
                  setManualBusy(false);
                }
              }}
              style={styles.cta}
              testID="presignup-manual-send-code"
            >
              {isFr ? 'Envoyer le code' : 'Send code'}
            </Button>
          </View>
        )}

        {stage === 'manualCode' && (
          <View testID="presignup-manual-code-step">
            <Text accessibilityRole="header" style={titleStyle}>
              {isFr ? 'Saisissez votre code' : 'Enter your code'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
              {isFr
                ? `Code envoyé à ${manualIdentifier.trim()}.`
                : `Code sent to ${manualIdentifier.trim()}.`}
            </Text>
            {manualError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {manualError}
              </Text>
            ) : null}
            <TextInput
              value={manualCode}
              onChangeText={(v) => {
                setManualCode(v);
                setManualError(null);
              }}
              keyboardType="number-pad"
              placeholder="123456"
              placeholderTextColor={colors.text.secondary}
              testID="presignup-manual-code"
              style={[
                styles.input,
                { backgroundColor: colors.surface, borderColor: colors.divider, color: colors.text.primary },
              ]}
            />
            <Button
              mode="contained"
              loading={manualBusy}
              disabled={manualBusy || manualCode.trim().length < 4}
              onPress={async () => {
                setManualBusy(true);
                setManualError(null);
                try {
                  if (manualMode === 'existing_account') {
                    const trimmed = manualIdentifier.trim();
                    const res = await verifyExistingLoginOtpMobile(
                      trimmed.includes('@')
                        ? { email: trimmed, otp: manualCode.trim() }
                        : { phone_number: trimmed, otp: manualCode.trim() }
                    );
                    if (!res.access_token) {
                      throw new Error(
                        isFr ? 'Code invalide ou expiré.' : 'Invalid or expired code.'
                      );
                    }
                    await clearMobilePresignupDraft().catch(() => undefined);
                    await auth.applySocialSessionTokens({
                      accessToken: res.access_token,
                      refreshToken: res.refresh_token,
                      idToken: res.id_token,
                      expiresIn: res.expires_in ?? 86400,
                      user: {},
                      isNewAccount: false,
                    });
                    if (seller) {
                      const st = await fetchMobileBusinessOnboardingStatus().catch(() => null);
                      if (st && (!st.hasBusiness || st.onboardingRequired)) {
                        auth.startBusinessOnboarding();
                      } else {
                        auth.setWelcomeBackNotice(true);
                      }
                    }
                  } else {
                    if (!manualAttemptId) {
                      throw new Error(
                        isFr ? 'Session de code expirée.' : 'Code session expired. Try again.'
                      );
                    }
                    const verified = await verifyManualSignupCodeMobile(
                      manualAttemptId,
                      manualCode.trim()
                    );
                    setManualFlowId(verified.flowId);
                    setStage('manualName');
                  }
                } catch (err: unknown) {
                  setManualError(
                    (err as Error)?.message ||
                      (isFr ? 'Code invalide ou expiré.' : 'Invalid or expired code.')
                  );
                } finally {
                  setManualBusy(false);
                }
              }}
              style={styles.cta}
              testID="presignup-manual-verify-code"
            >
              {isFr ? 'Vérifier' : 'Verify'}
            </Button>
          </View>
        )}

        {stage === 'manualName' && (
          <View testID="presignup-manual-name-step">
            <Text accessibilityRole="header" style={titleStyle}>
              {isFr ? 'Votre nom' : 'Your name'}
            </Text>
            {manualError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {manualError}
              </Text>
            ) : null}
            <TextInput
              value={manualFirstName}
              onChangeText={(v) => {
                setManualFirstName(v);
                setManualError(null);
              }}
              placeholder={isFr ? 'Prénom' : 'First name'}
              placeholderTextColor={colors.text.secondary}
              testID="presignup-manual-first-name"
              style={[
                styles.input,
                { backgroundColor: colors.surface, borderColor: colors.divider, color: colors.text.primary, marginBottom: 10 },
              ]}
            />
            <TextInput
              value={manualLastName}
              onChangeText={(v) => {
                setManualLastName(v);
                setManualError(null);
              }}
              placeholder={isFr ? 'Nom de famille' : 'Last name'}
              placeholderTextColor={colors.text.secondary}
              testID="presignup-manual-last-name"
              style={[
                styles.input,
                { backgroundColor: colors.surface, borderColor: colors.divider, color: colors.text.primary },
              ]}
            />
            <Button
              mode="contained"
              loading={manualBusy}
              disabled={manualBusy || !manualFirstName.trim() || !manualFlowId}
              onPress={async () => {
                if (!manualFlowId) return;
                setManualBusy(true);
                setManualError(null);
                try {
                  const id = latestDraftId.current ?? draftId ?? (await syncDraft(true));
                  if (!id) return;
                  const res = await completeManualSignupDraftMobile({
                    flowId: manualFlowId,
                    draftId: id,
                    first_name: manualFirstName.trim(),
                    last_name: manualLastName.trim() || undefined,
                    accept_terms: true,
                  });
                  if (!res.access_token) {
                    throw new Error(
                      isFr
                        ? 'Impossible de terminer la création du compte.'
                        : 'Could not finish creating your account.'
                    );
                  }
                  await clearMobilePresignupDraft().catch(() => undefined);
                  await auth.applySocialSessionTokens({
                    accessToken: res.access_token,
                    refreshToken: res.refresh_token,
                    idToken: res.id_token,
                    expiresIn: res.expires_in ?? 86400,
                    user: {},
                    isNewAccount: true,
                    needsBusinessOnboarding: seller,
                  });
                } catch (err: unknown) {
                  setManualError(
                    (err as Error)?.message ||
                      (isFr
                        ? 'Impossible de terminer la création du compte.'
                        : 'Could not finish creating your account.')
                  );
                } finally {
                  setManualBusy(false);
                }
              }}
              style={styles.cta}
              testID="presignup-manual-finish"
            >
              {isFr ? 'Créer mon compte' : 'Create my account'}
            </Button>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  subtitle: { fontSize: 15, marginBottom: 20 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  note: { textAlign: 'center', marginTop: 8, marginBottom: 16 },
  cta: { marginTop: 16, borderRadius: 12 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  errorText: { color: '#DC2626', marginTop: 6, marginBottom: 8, fontWeight: '600' },
});

export function PreSignupFlowScreen(props: Props) {
  return (
    <SignupErrorBoundary onBack={props.onBackToChooser}>
      <PreSignupFlowContent {...props} />
    </SignupErrorBoundary>
  );
}

export default PreSignupFlowScreen;
