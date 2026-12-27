import AsyncStorage from '@react-native-async-storage/async-storage';
import { analytics } from '@heycatch/sdk';
import { installHeyCatchMobilePrivacy } from './heycatchTransport';
import { safeAnalyticsId, sanitizeAnalyticsProperties } from './posthogPrivacy';

export interface HeyCatchUserTraits {
  user_type?: string | null;
  country_code?: string | null;
  preferred_language?: string | null;
}

const IDENTITY_STORAGE_KEY = 'rs_heycatch_identified';

let enabled = false;
let identified: boolean | null = null;
let lastIdentity: string | null = null;
let lastScreen: string | undefined;
let identityQueue: Promise<void> = Promise.resolve();

export function initHeyCatch(): void {
  if (enabled) return;
  try {
    if (!installHeyCatchMobilePrivacy()) {
      console.warn('HeyCatch disabled: privacy filter unavailable');
      return;
    }
    analytics.init({
      // Public, write-only project key for the Rendasua HeyCatch project.
      projectKey: 'hck_pk_MO9WK2fHDyDg29CfGltQuJQ6kAf_RV-4',
      install: {
        framework: 'react-native',
        frameworkVersion: '0',
        agent: 'other',
      },
    });
    enabled = true;
  } catch {
    console.warn('HeyCatch initialization failed');
  }
}

if (process.env.NODE_ENV !== 'test') {
  initHeyCatch();
}

export function isHeyCatchEnabled(): boolean {
  return enabled;
}

function enqueueIdentity(
  action: string,
  fn: () => Promise<void>
): Promise<void> {
  if (!enabled) return Promise.resolve();
  identityQueue = identityQueue.then(fn).catch(() => {
    console.warn('HeyCatch ' + action + ' failed');
  });
  return identityQueue;
}

async function hasIdentity(): Promise<boolean> {
  if (identified !== null) return identified;
  try {
    identified = (await AsyncStorage.getItem(IDENTITY_STORAGE_KEY)) === '1';
  } catch {
    // If storage cannot be read, reset to avoid attributing activity to a previous user.
    identified = true;
  }
  return identified;
}

async function rememberIdentity(value: boolean): Promise<void> {
  identified = value;
  try {
    if (value) await AsyncStorage.setItem(IDENTITY_STORAGE_KEY, '1');
    else await AsyncStorage.removeItem(IDENTITY_STORAGE_KEY);
  } catch {
    // The in-memory state still applies.
  }
}

export function identifyHeyCatchUser(
  userId: string,
  traits: HeyCatchUserTraits = {}
): Promise<void> {
  const id = safeAnalyticsId(userId);
  if (!id) return Promise.resolve();
  const safe: Record<string, string> = {};
  for (const key of [
    'user_type',
    'country_code',
    'preferred_language',
  ] as const) {
    const value = traits[key];
    if (typeof value === 'string' && value.trim()) {
      const cleaned = sanitizeAnalyticsProperties({ [key]: value.trim() })[key];
      if (typeof cleaned === 'string') safe[key] = cleaned;
    }
  }
  return enqueueIdentity('identify', async () => {
    const identity = JSON.stringify([id, safe]);
    if (identity === lastIdentity) return;
    // Persist first so a restart can still clear the identity after sign-out.
    await rememberIdentity(true);
    analytics.setIdentity(id, safe);
    lastIdentity = identity;
  });
}

export function resetHeyCatchUser(): Promise<void> {
  return enqueueIdentity('reset', async () => {
    lastIdentity = null;
    if (!(await hasIdentity())) return;
    analytics.resetIdentity();
    await rememberIdentity(false);
  });
}

export function captureHeyCatchScreen(screen: string | undefined): void {
  if (!enabled || !screen || screen === lastScreen) return;
  try {
    lastScreen = screen;
    analytics.trackScreen(screen);
  } catch {
    console.warn('HeyCatch screen tracking failed');
  }
}
