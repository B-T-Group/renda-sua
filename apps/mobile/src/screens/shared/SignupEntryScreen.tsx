import React, { useCallback, useEffect, useState } from 'react';
import SignupErrorBoundary from '../../components/common/SignupErrorBoundary';
import { FirstRunOnboardingScreen } from './onboarding/FirstRunOnboardingScreen';
import { PreSignupFlowScreen } from './onboarding/PreSignupFlowScreen';
import {
  presignupStartForIntent,
  resolveSignupEntry,
  type SignupEntryStart,
} from './signupEntryRouting';
import type { SignupScreenProps } from '../../navigation/types';

type Step = SignupEntryStart | { kind: 'browse' };

/**
 * Signup route entry. Shows welcome role cards when the role is unknown, then
 * "Create your account" with Google/Apple or email/phone.
 */
function SignupEntryContent(props: SignupScreenProps) {
  const { navigation, route } = props;
  const params = route.params;
  const [step, setStep] = useState<Step>(() => resolveSignupEntry(params));

  // A later navigation to Signup with new params (e.g. a nudge CTA) restarts the entry.
  useEffect(() => {
    setStep(resolveSignupEntry(params));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params?.preselectedPersona, params?.preselectedMainInterest, params?.preselectedRestaurant]);

  const goLogin = useCallback(() => {
    navigation.navigate('Login');
  }, [navigation]);

  const goBrowse = useCallback(() => {
    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    const tabNav = navigation.getParent();
    if (tabNav) tabNav.navigate('HomeTab' as never);
  }, [navigation]);

  // Skip on the welcome screen: browse as a guest.
  useEffect(() => {
    if (step.kind === 'browse') goBrowse();
  }, [step.kind, goBrowse]);

  if (step.kind === 'chooser' || step.kind === 'browse') {
    return (
      <FirstRunOnboardingScreen
        revisit
        onLogin={goLogin}
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
        onFinished={(result) => {
          const next = presignupStartForIntent(result.intent);
          setStep(next ?? { kind: 'browse' });
        }}
      />
    );
  }

  const roleKnownFromParams = Boolean(params?.preselectedPersona);
  return (
    <PreSignupFlowScreen
      key={'signup-entry-' + step.role + (step.stage ?? '')}
      role={step.role}
      initialStage={step.stage}
      initialActivities={step.activities}
      onBackToChooser={() => {
        if (roleKnownFromParams) {
          if (navigation.canGoBack()) navigation.goBack();
          else goLogin();
          return;
        }
        setStep({ kind: 'chooser' });
      }}
      onLogin={goLogin}
    />
  );
}

export default function SignupEntryScreen(props: SignupScreenProps) {
  return (
    <SignupErrorBoundary
      onBack={() => {
        if (props.navigation.canGoBack()) props.navigation.goBack();
        else props.navigation.navigate('Login');
      }}
    >
      <SignupEntryContent {...props} />
    </SignupErrorBoundary>
  );
}
