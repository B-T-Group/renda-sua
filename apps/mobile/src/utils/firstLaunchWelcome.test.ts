import { beforeEach, describe, expect, it, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as firstLaunch from './firstLaunchWelcome';
import { launchSplashTiming } from './launchSplashTiming';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

describe('first launch welcome', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    firstLaunch.resetFirstLaunchWelcomeForTests();
  });

  it('shows the first-launch heading once and persists the flag for later launches', async () => {
    const first = firstLaunch;
    expect(await first.loadFirstLaunchWelcome()).toBe(true);
    first.markFirstLaunchWelcomeSeen();
    expect(await AsyncStorage.getItem(first.FIRST_LAUNCH_WELCOME_KEY)).toBe(
      '1'
    );
    expect(await first.loadFirstLaunchWelcome()).toBe(true);

    firstLaunch.resetFirstLaunchWelcomeForTests();
    const next = firstLaunch;
    expect(await next.loadFirstLaunchWelcome()).toBe(false);
  });

  it('falls back to the regular heading when storage fails', async () => {
    const spy = vi
      .spyOn(AsyncStorage, 'getItem')
      .mockRejectedValueOnce(new Error('unavailable'));
    const mod = firstLaunch;
    expect(await mod.loadFirstLaunchWelcome()).toBe(false);
    spy.mockRestore();
  });

  it('has English and French headings', () => {
    expect(en.ftue.brandIntro.who.firstLaunchTitle).toBe('Welcome to Rendasua');
    expect(fr.ftue.brandIntro.who.firstLaunchTitle).toBe(
      'Bienvenue sur Rendasua'
    );
    expect(en.ftue.brandIntro.who.title).toBe('Your market, in one app.');
    expect(fr.ftue.brandIntro.who.title).toBe(
      'Votre marché, dans une seule app.'
    );
  });
});

describe('launch splash timing', () => {
  it('lasts about a second normally and is shorter for signed-in and reduced-motion users', () => {
    const total = (o: { signedIn: boolean; reduced: boolean }) => {
      const t = launchSplashTiming(o);
      return t.intro + t.fade;
    };
    expect(total({ signedIn: false, reduced: false })).toBeGreaterThanOrEqual(
      800
    );
    expect(total({ signedIn: false, reduced: false })).toBeLessThanOrEqual(
      1200
    );
    expect(total({ signedIn: true, reduced: false })).toBeLessThan(600);
    expect(launchSplashTiming({ signedIn: false, reduced: true }).intro).toBe(
      0
    );
    expect(total({ signedIn: false, reduced: true })).toBeLessThan(300);
  });
});
