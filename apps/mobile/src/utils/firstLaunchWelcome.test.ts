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
  it('lasts two seconds on first launch and 1.2 seconds on later cold starts', () => {
    const total = (o: Parameters<typeof launchSplashTiming>[0]) => {
      const t = launchSplashTiming(o);
      return t.intro + t.fade;
    };
    expect(
      total({ signedIn: false, reduced: false, firstLaunch: true })
    ).toBe(2000);
    expect(
      total({ signedIn: false, reduced: false, firstLaunch: false })
    ).toBe(1200);
    expect(total({ signedIn: true, reduced: false, firstLaunch: true })).toBe(
      1200
    );
    for (const firstLaunch of [true, false]) {
      for (const signedIn of [true, false]) {
        expect(launchSplashTiming({ signedIn, reduced: true, firstLaunch })).toEqual({
          intro: 0,
          fade: 180,
        });
      }
    }
  });
});
