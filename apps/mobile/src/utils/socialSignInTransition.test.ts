import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { socialSignInTransition } from './socialSignInTransition';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

describe('social sign-in transition', () => {
  afterEach(() => socialSignInTransition.end());

  it('notifies subscribers and ignores completion from an older attempt', () => {
    const listener = vi.fn();
    const unsubscribe = socialSignInTransition.subscribe(listener);
    const first = socialSignInTransition.begin(() => {});
    expect(socialSignInTransition.getSnapshot().active).toBe(true);
    const second = socialSignInTransition.begin(() => {});
    socialSignInTransition.end(first);
    expect(socialSignInTransition.isCurrent(second)).toBe(true);
    socialSignInTransition.end(second);
    expect(socialSignInTransition.getSnapshot().active).toBe(false);
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
  });

  it('abandons the timed-out attempt before retrying', () => {
    const calls: string[] = [];
    socialSignInTransition.begin(
      () => calls.push('retry'),
      () => calls.push('abandon')
    );
    socialSignInTransition.abandon(true);
    expect(calls).toEqual(['abandon', 'retry']);
    expect(socialSignInTransition.getSnapshot().active).toBe(false);
  });

  it('does not retry when the user signs out', () => {
    const retry = vi.fn();
    const abandon = vi.fn();
    socialSignInTransition.begin(retry, abandon);
    socialSignInTransition.abandon(false);
    expect(abandon).toHaveBeenCalledOnce();
    expect(retry).not.toHaveBeenCalled();
  });

  it('has English and French signing-in copy', () => {
    expect(en.persona.signingIn).toBe('Signing you in…');
    expect(fr.persona.signingIn).toBe('Connexion en cours…');
  });

  it('starts only after Google or Apple returns credentials', () => {
    const src = readFileSync(
      new URL('../services/socialAuthService.ts', import.meta.url),
      'utf8'
    );
    const browser = readFileSync(
      new URL('../services/googleBrowserSignIn.ts', import.meta.url),
      'utf8'
    );
    const google = browser.lastIndexOf("'Google sign-in was cancelled'");
    const googleSuccess = browser.indexOf('onProviderSuccess?.()');
    const invalid = browser.indexOf("'Google browser sign-in failed'");
    expect(google).toBeGreaterThan(-1);
    expect(invalid).toBeGreaterThan(google);
    expect(googleSuccess).toBeGreaterThan(invalid);
    expect(browser.indexOf("'/auth/social/mobile/complete'")).toBeGreaterThan(
      googleSuccess
    );
    const apple = src.indexOf("throw new Error('Apple sign-in was cancelled')");
    expect(src.indexOf('opts?.onProviderSuccess?.()')).toBeGreaterThan(apple);
  });
});
