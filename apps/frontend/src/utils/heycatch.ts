import { analytics } from '@heycatch/sdk';
import { environment } from '../config/environment';
import { sanitizeHeyCatchEvent } from './heycatchPrivacy';
import { safeAnalyticsId, sanitizeAnalyticsProperties } from './posthogPrivacy';

export interface HeyCatchUserTraits {
  user_type?: string | null;
  country_code?: string | null;
  preferred_language?: string | null;
}

const IDENTITY_STORAGE_KEY = 'rs_heycatch_identified';

let enabled = false;
let identified = false;
let lastIdentity: string | null = null;

function context(): Record<string, string> {
  const host = window.location.hostname;
  const local =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host.endsWith('.localhost');
  const development =
    local ||
    host.startsWith('dev.') ||
    environment.apiUrl.includes('dev.api.rendasua.com') ||
    !environment.isProduction;
  return {
    environment: development ? 'development' : 'production',
    platform: 'web',
  };
}

function rememberIdentity(value: boolean): void {
  identified = value;
  try {
    if (value) window.localStorage.setItem(IDENTITY_STORAGE_KEY, '1');
    else window.localStorage.removeItem(IDENTITY_STORAGE_KEY);
  } catch {
    // Storage may be unavailable; the in-memory state still applies.
  }
}

function hasIdentity(): boolean {
  if (identified) return true;
  try {
    return window.localStorage.getItem(IDENTITY_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function initHeyCatch(): void {
  if (enabled) return;
  try {
    analytics.init({
      // Public, write-only project key for the Rendasua HeyCatch project.
      projectKey: 'hck_pk_MO9WK2fHDyDg29CfGltQuJQ6kAf_RV-4',
      install: { framework: 'react', frameworkVersion: '19', agent: 'other' },
      maskAllText: true,
      maskAllElementAttributes: true,
      beforeSend: (event) =>
        event ? sanitizeHeyCatchEvent(event, context()) : event,
    });
    enabled = true;
  } catch {
    console.warn('HeyCatch initialization failed');
  }
}

if (process.env.NODE_ENV !== 'test') {
  initHeyCatch();
}

export function identifyHeyCatchUser(
  userId: string,
  traits: HeyCatchUserTraits = {},
  createdAt?: string | null
): void {
  if (!enabled) return;
  try {
    const id = safeAnalyticsId(userId);
    if (!id) return;
    const safe: Record<string, string> = {};
    for (const key of [
      'user_type',
      'country_code',
      'preferred_language',
    ] as const) {
      const value = traits[key];
      if (typeof value === 'string' && value.trim()) {
        const cleaned = sanitizeAnalyticsProperties({ [key]: value.trim() })[
          key
        ];
        if (typeof cleaned === 'string') safe[key] = cleaned;
      }
    }
    const signupDate =
      createdAt && !Number.isNaN(Date.parse(createdAt))
        ? new Date(createdAt).toISOString()
        : undefined;
    const identity = JSON.stringify([id, safe, signupDate]);
    if (identity === lastIdentity) return;
    analytics.setIdentity(
      id,
      safe,
      signupDate ? { signup_date: signupDate } : undefined
    );
    lastIdentity = identity;
    rememberIdentity(true);
  } catch {
    console.warn('HeyCatch identify failed');
  }
}

/** Clears a signed-in identity while preserving anonymous visitor activity. */
export function resetHeyCatchUser(): void {
  if (!enabled) return;
  try {
    lastIdentity = null;
    if (!hasIdentity()) return;
    analytics.resetIdentity();
    rememberIdentity(false);
  } catch {
    console.warn('HeyCatch reset failed');
  }
}
