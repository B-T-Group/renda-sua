import React, { useCallback, useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { InteractionManager, View, StyleSheet } from 'react-native';
import { useStore } from '../stores/RootStore';

import PersonaSessionGate from '../screens/shared/PersonaSessionGate';
import SignupSuccessScreen from '../screens/shared/SignupSuccessScreen';
import SignupCreditsScreen from '../screens/shared/SignupCreditsScreen';
import FirstRunOnboardingScreen from '../screens/shared/onboarding/FirstRunOnboardingScreen';
import { BrandIntroScreen } from '../screens/shared/onboarding/BrandIntroScreen';
import type { BrandIntroAudience } from '../constants/brandIntro';
import {
  trackOnboardingCompleted,
  trackPersonaIntentSelected,
} from '../utils/ftueAnalytics';
import RoleIntroScreen from '../screens/shared/roleIntro/RoleIntroScreen';
import { preSignupPlan, type PreSignupPlan } from '../constants/preSignupIntent';
import {
  PreSignupFlowScreen,
  mainInterestForActivities,
  restaurantAnswerForActivities,
  type PresignupResult,
  type PresignupRole,
} from '../screens/shared/onboarding/PreSignupFlowScreen';
import { PersonalizeScreen } from '../screens/shared/onboarding/PersonalizeScreen';
import type { PersonaIntent } from '../constants/onboarding';
import { buildFtueSignupPrefill, saveFtueSignupPrefill } from '../utils/ftueSignupPrefill';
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

type PreSignupFlow = {
  plan: PreSignupPlan;
  intent: PersonaIntent;
  step: 'personalize' | 'intro';
  /** Answer from the personalise step ('' when skipped). */
  value: string;
};

function AppNavigatorContent() {
  const { auth, persona, savedAccounts, ftue } = useStore();
  const [enablingBio, setEnablingBio] = useState(false);
  const [guestLaunch, setGuestLaunch] = useState<GuestLaunch | null>(null);
  /**
   * Before signup: the one-question personalise step for the chosen role, then that role's
   * intro slides (with a personalised last slide), then Signup prefilled with the answer.
   */
  const [preSignup, setPreSignup] = useState<PreSignupFlow | null>(null);
  /** Back from the personalise step shows the chooser again (onboarding is already marked done). */
  const [chooserAgain, setChooserAgain] = useState(false);
  /** Redesigned pre-signup steps after the role choice (activities, business name, account). */
  const [presignupRole, setPresignupRole] = useState<{
    role: PresignupRole;
    activities?: Array<'store' | 'restaurant' | 'rentals'>;
    stage?: 'activities' | 'businessName' | 'account';
  } | null>(null);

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
    setPreSignup(null);
    setChooserAgain(false);
    setGuestLaunch({
      preferBrowse: false,
      initialAuthRoute: 'Signup',
      initialSignupParams: plan.signup,
    });
  }, []);

  const handleOnboardingFinished = useCallback(
    (result: OnboardingFinishResult) => {
      const plan = preSignupPlan(result.intent);
      setChooserAgain(false);
      if (!plan) {
        void saveFtueSignupPrefill(null);
        setGuestLaunch({ preferBrowse: true });
        return;
      }
      // Redesign: no personalise question or intro slides before signup.
      // Sell opens "What do you offer?"; Buy or rent / Deliver and earn open "Create your account".
      void saveFtueSignupPrefill(null);
      if (result.intent === 'sell') setPresignupRole({ role: 'business' });
      else if (result.intent === 'restaurant')
        setPresignupRole({ role: 'business', activities: ['restaurant'], stage: 'businessName' });
      else if (result.intent === 'rent')
        setPresignupRole({ role: 'business', activities: ['rentals'], stage: 'businessName' });
      else setPresignupRole({ role: result.intent === 'deliver' ? 'agent' : 'client' });
    },
    []
  );

  const handlePersonalized = useCallback(
    (value: string) => {
      if (!preSignup) return;
      // Local only: kept on the device to prefill signup, cleared once signup succeeds.
      void saveFtueSignupPrefill(buildFtueSignupPrefill(preSignup.intent, value));
      if (ftue.shouldShowRoleIntro(preSignup.plan.persona)) {
        setPreSignup({ ...preSignup, step: 'intro', value });
        return;
      }
      goToSignup(preSignup.plan);
    },
    [ftue, goToSignup, preSignup]
  );

  /** Welcome-slide card: same tracking as the chooser, then the matching pre-signup step. */
  const handleBrandIntroAudience = useCallback(
    (audience: BrandIntroAudience) => {
      const intent: PersonaIntent = audience === 'business' ? 'sell' : audience === 'agent' ? 'deliver' : 'buy';
      trackPersonaIntentSelected(intent, { source: 'brand_intro' });
      trackOnboardingCompleted({ persona_intent: intent, outcome: 'completed' });
      void ftue.markBrandIntroSeen();
      void ftue.completeOnboarding('completed', intent);
      void saveFtueSignupPrefill(null);
      setChooserAgain(false);
      if (intent === 'sell') setPresignupRole({ role: 'business' });
      else setPresignupRole({ role: intent === 'deliver' ? 'agent' : 'client' });
    },
    [ftue]
  );

  if (!auth.isAuthenticated) {
    if (presignupRole && !guestLaunch) {
      const role = presignupRole.role;
      const openSignup = (r: PresignupResult) => {
        const restaurant = restaurantAnswerForActivities(r.activities);
        setPresignupRole(null);
        setChooserAgain(false);
        setGuestLaunch({
          preferBrowse: false,
          initialAuthRoute: 'Signup',
          initialSignupParams: {
            preselectedPersona: r.role,
            ...(r.role === 'business'
              ? {
                  preselectedMainInterest:
                    mainInterestForActivities(r.activities) === 'rent_items'
                      ? ('rent_items' as const)
                      : ('sell_items' as const),
                  ...(restaurant === true ? { preselectedRestaurant: true } : {}),
                }
              : {}),
            presignup: r,
            source: 'onboarding',
          },
        });
      };
      return (
        <PreSignupFlowScreen
          key={'presignup-' + role + (presignupRole.stage ?? '')}
          role={role}
          initialStage={presignupRole.stage}
          initialActivities={presignupRole.activities}
          onBackToChooser={() => {
            setPresignupRole(null);
            setChooserAgain(true);
          }}
          onEmailPhone={openSignup}
          onLogin={() => {
            setPresignupRole(null);
            setGuestLaunch({ preferBrowse: false, initialAuthRoute: 'Login' });
          }}
        />
      );
    }

    if (preSignup && !guestLaunch) {
      const { plan } = preSignup;
      if (preSignup.step === 'personalize') {
        return (
          <PersonalizeScreen
            key={`pre-signup-personalize-${plan.track}`}
            intent={preSignup.intent}
            track={plan.track}
            initialValue={preSignup.value}
            onSubmit={handlePersonalized}
            onBack={() => {
              setPreSignup(null);
              setChooserAgain(true);
            }}
          />
        );
      }
      return (
        <RoleIntroScreen
          key={`pre-signup-intro-${plan.track}`}
          persona={plan.persona}
          track={plan.track}
          personal={{ value: preSignup.value }}
          onBack={() => setPreSignup({ ...preSignup, step: 'personalize' })}
          onDone={() => {
            void ftue.markRoleIntroSeen(plan.persona);
            goToSignup(plan);
          }}
        />
      );
    }

    if (chooserAgain && !guestLaunch) {
      return <FirstRunOnboardingScreen revisit onFinished={handleOnboardingFinished} onLogin={() => {
            setChooserAgain(false);
            setGuestLaunch({ preferBrowse: false, initialAuthRoute: 'Login' });
          }} />;
    }

    // FTUE first (including upgrades), even when Continue-as accounts exist.
    if (!guestLaunch && ftue.shouldShowOnboarding) {
      if (ftue.shouldShowBrandIntro) {
        return (
          <BrandIntroScreen
            onDone={() => void ftue.markBrandIntroSeen()}
            onSelectAudience={handleBrandIntroAudience}
          />
        );
      }
      return <FirstRunOnboardingScreen onFinished={handleOnboardingFinished} onLogin={() => {
            setChooserAgain(false);
            setGuestLaunch({ preferBrowse: false, initialAuthRoute: 'Login' });
          }} />;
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
