import AsyncStorage from '@react-native-async-storage/async-storage';

import React, { useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../../stores/RootStore';
import { useTheme } from '../../../contexts/ThemeContext';
import SignupErrorBoundary from '../../../components/common/SignupErrorBoundary';
import {
  applyServerSignupDraftMobile,
  PENDING_ONBOARDING_REFERRAL_KEY,
  saveServerSignupDraftMobile,
} from '../../../services/signupDraftService';
import {
  socialSignupCopy,
  type SocialRoleDetails,
  type SocialSignupState,
} from '../../../utils/socialSignup';
import type { PersonaSlug } from '../../../types/persona';
import { BrandIntroScreen } from './BrandIntroScreen';
import { PreSignupFlowScreen } from './PreSignupFlowScreen';

const noop = () => {};

function Content({ pending }: { pending: SocialSignupState }) {
  const { auth, persona } = useStore();
  const { i18n } = useTranslation();
  const copy = socialSignupCopy(i18n?.language);
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const [role, setRole] = useState<'business' | 'agent' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  /** Once the server has added a role, retries only switch to that role. */
  const created = useRef<'business' | 'agent' | null>(null);

  const assertCurrent = () => {
    if (!auth.isAuthenticated || auth.user?.id !== pending.userId) {
      throw new Error('SESSION_CHANGED');
    }
  };

  const finish = async (target: PersonaSlug) => {
    await persona.waitForReadySession();
    assertCurrent();
    if (
      target !== 'client' ||
      persona.activePersona !== 'client' ||
      !persona.showMainApp
    ) {
      await persona.refreshPersonasFromServer();
      assertCurrent();
      if (!persona.personas.includes(target))
        throw new Error('PERSONA_NOT_AVAILABLE');
      await persona.selectPersona(target);
      assertCurrent();
    }
    auth.completeSocialSignupOnboarding();
  };

  const choose = async (audience: 'business' | 'agent' | 'shopper') => {
    if (inFlight.current) return;
    setError(null);
    if (created.current) {
      setRole(created.current);
      return;
    }
    if (audience === 'business') {
      // Account already exists. Collect activities, one name and address
      // on the authenticated onboarding screens so dual activities create
      // two locations instead of the legacy single-location draft apply.
      inFlight.current = true;
      setBusy(true);
      void (async () => {
        try {
          const referral = pending.referralCode?.trim();
          if (referral) {
            await AsyncStorage.setItem(PENDING_ONBOARDING_REFERRAL_KEY, referral);
          }
          auth.completeSocialSignupOnboarding();
          auth.startBusinessOnboarding();
        } catch {
          setError(copy.roleFailed);
        } finally {
          inFlight.current = false;
          setBusy(false);
        }
      })();
      return;
    }
    if (audience !== 'shopper') {
      setRole(audience);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      await finish('client');
    } catch {
      // The account already exists; the normal session gate can retry loading it.
      if (auth.isAuthenticated && auth.user?.id === pending.userId) {
        if (persona.loadError) {
          auth.completeSocialSignupOnboarding();
        } else {
          setError(copy.roleFailed);
        }
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const complete = async (details: SocialRoleDetails) => {
    if (inFlight.current) throw new Error('IN_PROGRESS');
    inFlight.current = true;
    try {
      if (!created.current) {
        await persona.waitForReadySession();
        assertCurrent();
        const referral = details.referralCode.trim() || undefined;
        if (details.role === 'business') {
          const draft = await saveServerSignupDraftMobile({
            persona: 'business',
            country: details.country,
            language: i18n?.language?.toLowerCase().startsWith('fr')
              ? 'fr'
              : 'en',
            activities: details.activities,
            businessName: details.businessName,
            storeLocation: details.storeLocation,
            referralCode: referral,
            acceptedTerms: true,
          });
          assertCurrent();
          if (!draft.draftId) throw new Error('DRAFT_NOT_SAVED');
          const applied = await applyServerSignupDraftMobile(draft.draftId);
          if (!applied?.success) {
            // A previous request may have created the business before its response was lost.
            if (
              !(
                applied &&
                'code' in applied &&
                applied.code === 'BUSINESS_ALREADY_EXISTS'
              )
            ) {
              throw new Error('BUSINESS_NOT_CREATED');
            }
          }
        } else {
          await persona.enrollPersona('agent', {
            agent_focus: details.agentFocus || 'both',
            referral_agent_code: referral,
          });
        }
        created.current = details.role;
      }
      assertCurrent();
      await finish(created.current);
    } finally {
      inFlight.current = false;
    }
  };

  // Once a role has been attached, don't let the user switch to a different role.
  const backToRoles = () => {
    if (inFlight.current) return;
    if (created.current) {
      const target = created.current;
      inFlight.current = true;
      setBusy(true);
      setRole(null);
      void finish(target)
        .catch(() => setError(copy.roleFailed))
        .finally(() => {
          inFlight.current = false;
          setBusy(false);
        });
      return;
    }
    setRole(null);
  };

  if (role && !created.current) {
    return (
      <PreSignupFlowScreen
        key={role}
        role={role}
        onBackToChooser={backToRoles}
        onEmailPhone={noop}
        onLogin={noop}
        postSignup={{
          country: pending.country,
          referralCode: pending.referralCode,
          onComplete: complete,
        }}
      />
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <BrandIntroScreen
        signedIn
        onSkip={noop}
        onLogin={noop}
        onSelectAudience={(audience) => {
          if (created.current) {
            const target = created.current;
            if (inFlight.current) return;
            inFlight.current = true;
            setBusy(true);
            setError(null);
            void finish(target)
              .catch(() => setError(copy.roleFailed))
              .finally(() => {
                inFlight.current = false;
                setBusy(false);
              });
            return;
          }
          void choose(audience);
        }}
      />
      {error ? (
        <View
          style={[
            styles.message,
            {
              bottom: insets.bottom + spacing.md,
              backgroundColor: colors.surface,
            },
          ]}
        >
          <Text
            accessibilityRole="alert"
            style={{ color: '#DC2626', textAlign: 'center' }}
          >
            {error}
          </Text>
        </View>
      ) : null}
      {busy ? (
        <View style={[styles.busy, { backgroundColor: colors.surface }]}>
          <ActivityIndicator color={colors.primary.main} />
        </View>
      ) : null}
    </View>
  );
}

function SocialSignupRoleRoot() {
  const { auth } = useStore();
  const pending = auth.socialSignupOnboarding;
  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);
  if (!auth.hasSocialSignupOnboarding || !pending) return null;
  return (
    <SignupErrorBoundary
      onBack={() => {
        // Allow the newly created account to continue as a shopper if rendering fails.
        auth.completeSocialSignupOnboarding();
      }}
    >
      <ObservedContent key={pending.userId} pending={pending} />
    </SignupErrorBoundary>
  );
}

const ObservedContent = observer(Content);
const styles = StyleSheet.create({
  message: {
    position: 'absolute',
    left: 20,
    right: 20,
    padding: 12,
    borderRadius: 12,
    zIndex: 10,
  },
  busy: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.85,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 11,
  },
});

export const SocialSignupRoleScreen = observer(SocialSignupRoleRoot);
export default SocialSignupRoleScreen;
