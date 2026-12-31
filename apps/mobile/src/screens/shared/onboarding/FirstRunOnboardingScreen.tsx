import React from 'react';
import SignupErrorBoundary from '../../../components/common/SignupErrorBoundary';
import { observer } from 'mobx-react-lite';
import { useStore } from '../../../stores/RootStore';
import {
  trackOnboardingCompleted,
  trackOnboardingSkipped,
} from '../../../utils/ftueAnalytics';
import { BrandIntroScreen } from './BrandIntroScreen';
import { useFirstRunOnboarding, type OnboardingFinishResult } from './useFirstRunOnboarding';

type Props = {
  onFinished: (result: OnboardingFinishResult) => void;
  /** Shown again after Back from step 2: don't re-send started/completed events. */
  revisit?: boolean;
  onLogin: () => void;
  onBack?: () => void;
};

/** Step 1 of signup: the welcome screen, whose cards choose the role. */
function FirstRunOnboardingScreenBase({ onFinished, revisit, onLogin, onBack }: Props) {
  const { ftue, market } = useStore();
  const { onSelectIntent } = useFirstRunOnboarding({ onFinished, revisit });
  const countryCode = market.selectedCountryCode;

  const onSkip = () => {
    onFinished({ intent: 'explore', outcome: 'skipped' });
    if (!revisit) {
      trackOnboardingSkipped('intent', { country_code: countryCode });
      trackOnboardingCompleted({
        persona_intent: 'explore',
        country_code: countryCode,
        outcome: 'skipped',
      });
      void ftue.completeOnboarding('skipped', 'explore');
    }
    void ftue.markBrandIntroSeen();
  };

  return (
    <BrandIntroScreen
      onSkip={onSkip}
      onLogin={onLogin}
      onBack={onBack}
      onSelectAudience={(audience) => {
        void ftue.markBrandIntroSeen();
        onSelectIntent(audience === 'business' ? 'sell' : audience === 'agent' ? 'deliver' : 'buy');
      }}
    />
  );
}

const ObservedFirstRun = observer(FirstRunOnboardingScreenBase);
export function FirstRunOnboardingScreen(props: Props) {
  return (
    <SignupErrorBoundary onBack={props.onLogin}>
      <ObservedFirstRun {...props} />
    </SignupErrorBoundary>
  );
}
export default FirstRunOnboardingScreen;
