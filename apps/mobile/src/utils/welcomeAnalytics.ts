import { useEffect, useRef } from 'react';
import { capturePostHogEvent } from '../services/posthog';

export type WelcomeOption =
  | 'business'
  | 'agent'
  | 'shopper'
  | 'browse_first'
  | 'log_in'
  | 'how_it_works';

export function welcomeLanguage(language?: string): 'en' | 'fr' {
  return language?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

function properties(firstLaunch: boolean, language?: string) {
  return { first_launch: firstLaunch, language: welcomeLanguage(language), platform: 'mobile' as const };
}

export function trackWelcomeOption(option: WelcomeOption, firstLaunch: boolean, language?: string) {
  capturePostHogEvent('welcome_option_selected', { option, ...properties(firstLaunch, language) });
}

export function trackWelcomeLanguage(from: string | undefined, to: string) {
  const previous = welcomeLanguage(from);
  const next = welcomeLanguage(to);
  if (previous !== next) {
    capturePostHogEvent('welcome_language_changed', { from: previous, to: next });
  }
}

export function trackWelcomeStorySwipe(slideIndex: number) {
  capturePostHogEvent('welcome_story_swiped', { slide_index: slideIndex });
}

/** One view per mounted welcome screen, once the first-launch flag is known. */
export function useWelcomeView(firstLaunch: boolean | null, language?: string) {
  const viewed = useRef(false);
  useEffect(() => {
    if (firstLaunch === null || viewed.current) return;
    viewed.current = true;
    capturePostHogEvent('welcome_viewed', properties(firstLaunch, language));
  }, [firstLaunch, language]);
}
