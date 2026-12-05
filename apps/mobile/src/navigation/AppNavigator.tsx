import React, { useCallback, useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { InteractionManager, View, StyleSheet } from 'react-native';
import { useStore } from '../stores/RootStore';

import PersonaSessionGate from '../screens/shared/PersonaSessionGate';
import SignupSuccessScreen from '../screens/shared/SignupSuccessScreen';
import SignupCreditsScreen from '../screens/shared/SignupCreditsScreen';
import FirstRunOnboardingScreen from '../screens/shared/onboarding/FirstRunOnboardingScreen';
import { BrandIntroScreen } from '../screens/shared/onboarding/BrandIntroScreen';
import RoleIntroScreen from '../screens/shared/roleIntro/RoleIntroScreen';
import { preSignupPlan, type PreSignupPlan } from '../constants/preSignupIntent';
import type { OnboardingFinishResult } from '../screens/shared/onboarding/useFirstRunOnboarding';
import { NonProdEnvBanner } from '../components/common/NonProdEnvBanner';
import { EnableBiometricSheet } from '../components/auth/EnableBiometricSheet';
import { GuestRootNavigator } from './GuestRootNavigator';
import { AgentRootNavigator, type AgentAppNavScreen } from './AgentRootNavigator';
import { ClientRootNavigator, type ClientAppNavScreen } from './ClientRootNavigator';
import { BusinessRootNavigator, type BusinessAppNavScreen } from './BusinessRootNavigator';
import { DelegateRootNavigator, type DelegateAppNavScreen } from './DelegateRootNavigator';
import SessionService from '../services/session/SessionService';
import type { AuthStackParamList } from './types';

export type AppNavScreen =
  | AgentAppNavScreen
  | ClientAppNavScreen
  | BusinessAppNavScreen
  | DelegateAppNavScreen;

type GuestLaunch = {
  preferBrowse: boolean;
  initialAuthRoute?: keyof AuthStackParamList;
  initialSignupParams?: AuthStackParamList['Signup'];
};

const FACE_ID_SHEET_HIDE_MS = 400;

function waitForSheetHide(): Promise<void> {
  return new Promise((resolve) => {
    InteractionManager.runAfterInteractions(() => {
      setTimeout(resolve, FACE_ID_SHEET_HIDE_MS);
    });
  });
}

function AppNavigatorContent() {
  const { auth, persona, savedAccounts, ftue } = useStore();
  const [enablingBio, setEnablingBio] = useState(false);
  const [guestLaunch, setGuestLaunch] = useState<GuestLaunch | null>(null);
  /** The chosen role's intro slides, shown before signup. */
  const [preSignupIntro, setPreSignupIntro] = useState<PreSignupPlan | null>(null);

  useEffect(() => {
    if (auth.isAuthenticated) {
      setGuestLaunch(null);
      void persona.ensureSession();
      void ftue.markCompletedIfNeeded();
    }
  }, [auth.isAuthenticated, auth.user?.id, persona, ftue]);

  const handleEnableBiometric = useCallback(async () => {
    setEnablingBio(true);
    SessionService.dismissBiometricPrompt();
    await waitForSheetHide();
    try {
      await SessionService.enableBiometricsForActiveAccount();
    } finally {
      setEnablingBio(false);
    }
  }, []);

  const handleDismissBiometric = useCallback(() => {
    SessionService.dismissBiometricPrompt();
  }, []);

  const goToSignup = useCallback((plan: PreSignupPlan) => {
    setPreSignupIntro(null);
    setGuestLaunch({
      preferBrowse: false,
      initialAuthRoute: 'Signup',
      initialSignupParams: plan.signup,
    });
  }, []);

  const handleOnboardingFinished = useCallback(
    (result: OnboardingFinishResult) => {
      const plan = preSignupPlan(result.intent);
      if (!plan) {
        setGuestLaunch({ preferBrowse: true });
        return;
      }
      // Role intro slides first (once per role per device), then create the account.
      if (ftue.shouldShowRoleIntro(plan.persona)) {
        setPreSignupIntro(plan);
        return;
      }
      goToSignup(plan);
    },
    [ftue, goToSignup]
  );

  if (!auth.isAuthenticated) {
    if (preSignupIntro && !guestLaunch) {
      return (
        <RoleIntroScreen
          key={`pre-signup-intro-${preSignupIntro.track}`}
          persona={preSignupIntro.persona}
          track={preSignupIntro.track}
          onDone={() => {
            void ftue.markRoleIntroSeen(preSignupIntro.persona);
            goToSignup(preSignupIntro);
          }}
        />
      );
    }

    // FTUE first (including upgrades), even when Continue-as accounts exist.
    if (!guestLaunch && ftue.shouldShowOnboarding) {
      if (ftue.shouldShowBrandIntro) {
        return <BrandIntroScreen onDone={() => void ftue.markBrandIntroSeen()} />;
      }
      return <FirstRunOnboardingScreen onFinished={handleOnboardingFinished} />;
    }

    if (guestLaunch) {
      return (
        <GuestRootNavigator
          preferBrowse={guestLaunch.preferBrowse}
          initialAuthRoute={guestLaunch.initialAuthRoute}
          initialSignupParams={guestLaunch.initialSignupParams}
        />
      );
    }

    // Returning guests / post-FTUE: Continue-as when available, else browse-first.
    if (!savedAccounts.shouldShowContinueAs) {
      return <GuestRootNavigator preferBrowse />;
    }

    const initialAuthRoute = 'SavedAccounts' as const;
    return <GuestRootNavigator initialAuthRoute={initialAuthRoute} />;
  }

  const mainContent = (() => {
    if (auth.signupWelcomePending) {
      // New account only: the role intro slides come first, once per role.
      const introPersona = auth.signupWelcomePersona ?? 'client';
      if (ftue.shouldShowRoleIntro(introPersona)) {
        return (
          <RoleIntroScreen
            key={`role-intro-${introPersona}`}
            persona={introPersona}
            onDone={() => void ftue.markRoleIntroSeen(introPersona)}
          />
        );
      }
      return <SignupSuccessScreen />;
    }
    if (auth.signupCreditsPending) {
      return <SignupCreditsScreen />;
    }
    if (!persona.showMainApp) {
      return <PersonaSessionGate />;
    }
    const personaKey = persona.activePersona;
    if (persona.isDelegationContext) {
      const delId =
        persona.activeContext?.kind === 'delegation'
          ? persona.activeContext.delegationId
          : 'delegation';
      return <DelegateRootNavigator key={`delegation-${delId}`} />;
    }
    if (persona.activePersona === 'client') {
      return <ClientRootNavigator key={personaKey} />;
    }
    if (persona.activePersona === 'business') {
      return <BusinessRootNavigator key={personaKey} />;
    }
    return <AgentRootNavigator key={personaKey} />;
  })();

  return (
    <>
      {mainContent}
      <EnableBiometricSheet
        visible={auth.biometricPromptPending && auth.isAuthenticated}
        onEnable={() => void handleEnableBiometric()}
        onDismiss={handleDismissBiometric}
        loading={enablingBio}
      />
    </>
  );
}

const Observed = observer(AppNavigatorContent);

export default function AppNavigator() {
  return (
    <View style={styles.wrapper}>
      <NonProdEnvBanner />
      <Observed />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1 },
});
