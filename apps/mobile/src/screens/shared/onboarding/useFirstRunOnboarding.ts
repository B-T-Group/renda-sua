import { useCallback, useEffect, useRef } from 'react';
import { useWindowDimensions } from 'react-native';
import type { PersonaIntent } from '../../../constants/onboarding';
import { useStore } from '../../../stores/RootStore';
import {
  trackOnboardingCompleted,
  trackOnboardingScreenViewed,
  trackOnboardingStarted,
  trackPersonaIntentSelected,
} from '../../../utils/ftueAnalytics';

export type OnboardingFinishResult = {
  intent: PersonaIntent;
  outcome: 'completed' | 'skipped';
};

type Options = {
  onFinished: (result: OnboardingFinishResult) => void;
};

/**
 * First run: one screen, "What would you like to do today?". The choice leads to that role's
 * intro slides and then signup (see AppNavigator), or to browsing without an account.
 */
export function useFirstRunOnboarding({ onFinished }: Options) {
  const { width } = useWindowDimensions();
  const { ftue, market } = useStore();
  const startedRef = useRef(false);
  const countryCode = market.selectedCountryCode;

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    trackOnboardingStarted({ country_code: countryCode });
    trackOnboardingScreenViewed('intent', 0, { country_code: countryCode });
  }, [countryCode]);

  const onSelectIntent = useCallback(
    (intent: PersonaIntent) => {
      trackPersonaIntentSelected(intent, {
        country_code: countryCode,
        source: 'onboarding',
      });
      trackOnboardingCompleted({
        persona_intent: intent,
        country_code: countryCode,
        outcome: 'completed',
      });
      // Hand over first so the next screen is chosen in the same render as the store update.
      onFinished({ intent, outcome: 'completed' });
      void ftue.completeOnboarding('completed', intent);
    },
    [countryCode, ftue, onFinished]
  );

  return { width, onSelectIntent };
}
