import AsyncStorage from '@react-native-async-storage/async-storage';
import PostHogClient from 'posthog-react-native';
import { getEnvName } from '../config/auth0';
import { registerEnvChangeListener } from '../config/envSwitch';
import { POSTHOG_HOST, POSTHOG_KEY } from '../config/posthogConfig';
import {
  safeAnalyticsId,
  sanitizeAnalyticsProperties,
} from './posthogPrivacy';

export interface PostHogUserTraits {
  user_type?: string | null;
  country_code?: string | null;
  preferred_language?: string | null;
}

type Client = PostHogClient;

let client: Client | null = null;
let ready = false;
let started = false;
let disabled = false;
let queue: Array<(ph: Client) => void> = [];
let lastScreen: string | null = null;
let unsubscribeEnv: (() => void) | null = null;

function analyticsEnvironment(): 'development' | 'production' {
  return getEnvName() === 'prod' ? 'production' : 'development';
}

function superProperties() {
  return { environment: analyticsEnvironment(), platform: 'mobile' };
}

function warn(action: string): void {
  console.warn(`PostHog ${action} failed`);
}

function safely(action: string, fn: () => void): void {
  try {
    fn();
  } catch {
    warn(action);
  }
}

function run(action: string, fn: (ph: Client) => void): void {
  if (disabled) return;
  const wrapped = (ph: Client) => safely(action, () => fn(ph));
  if (client && ready) {
    wrapped(client);
  } else if (queue.length < 100) {
    queue.push(wrapped);
  }
}

function currentIdentifiedUser(ph: Client): string | null {
  const mode = ph.getPersistedProperty<string>(
    'person_mode' as Parameters<Client['getPersistedProperty']>[0]
  );
  return mode === 'identified' ? ph.getDistinctId() : null;
}

function resetClient(ph: Client): void {
  ph.reset();
  void Promise.resolve(ph.register(superProperties())).catch(() =>
    warn('register')
  );
}

export function initPostHog(): void {
  if (started || disabled) return;
  if (
    process.env.NODE_ENV === 'test' ||
    !POSTHOG_KEY.trim()
  ) {
    disabled = true;
    queue = [];
    return;
  }
  started = true;
  try {
    const PostHog = PostHogClient;
    const ph = new PostHog(POSTHOG_KEY.trim(), {
      host: POSTHOG_HOST,
      customStorage: {
        getItem: (key: string) => AsyncStorage.getItem(key),
        setItem: (key: string, value: string) => AsyncStorage.setItem(key, value),
        removeItem: (key: string) => AsyncStorage.removeItem(key),
      },
      personProfiles: 'identified_only',
      captureAppLifecycleEvents: true,
      enableSessionReplay: false,
      preloadFeatureFlags: false,
      disableSurveys: true,
      before_send: (event) => {
        if (!event) return event;
        try {
          const props = { ...(event.properties ?? {}) };
          // Deep links can contain credentials or personal data.
          for (const key of Object.keys(props)) {
            if (key === '$deeplink' || key === '$initial_deeplink' || key === '$current_url') {
              const value = props[key];
              if (typeof value === 'string') {
                props[key] = value.split(/[?#]/)[0];
              }
            }
          }
          props['environment'] = analyticsEnvironment();
          props['platform'] = 'mobile';
          return { ...event, properties: props };
        } catch {
          return null;
        }
      },
    });
    client = ph;
    unsubscribeEnv = registerEnvChangeListener(() => {
      safely('environment change', () => {
        void Promise.resolve(ph.register(superProperties())).catch(() =>
          warn('register')
        );
      });
    });
    void ph
      .ready()
      .then(async () => {
        await ph.register(superProperties());
        ready = true;
        const pending = queue;
        queue = [];
        for (const fn of pending) fn(ph);
      })
      .catch(() => {
        disabled = true;
        client = null;
        queue = [];
        unsubscribeEnv?.();
        unsubscribeEnv = null;
        warn('initialization');
      });
  } catch {
    disabled = true;
    client = null;
    queue = [];
    unsubscribeEnv?.();
    unsubscribeEnv = null;
    warn('initialization');
  }
}

export function capturePostHogEvent(
  event: string,
  props?: Record<string, unknown>
): void {
  safely('capture', () => {
    const properties = sanitizeAnalyticsProperties(props);
    delete properties['platform'];
    const capturedEnvironment = analyticsEnvironment();
    run('capture', (ph) => {
      ph.capture(event, {
        ...properties,
        environment: capturedEnvironment,
        platform: 'mobile',
      });
    });
  });
}

export function capturePostHogScreen(screen: string | undefined): void {
  safely('screen', () => {
    if (!screen || screen === lastScreen) return;
    const previous = lastScreen;
    lastScreen = screen;
    run('screen', (ph) => {
      void Promise.resolve(
        ph.screen(screen, previous ? { previous_screen: previous } : undefined)
      ).catch(() => warn('screen'));
    });
  });
}

export function identifyPostHogUser(
  userId: string,
  traits: PostHogUserTraits = {}
): void {
  safely('identify', () => {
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
        const cleaned = sanitizeAnalyticsProperties({ [key]: value.trim() })[key];
        if (typeof cleaned === 'string') safe[key] = cleaned;
      }
    }
    run('identify', (ph) => {
      const previous = currentIdentifiedUser(ph);
      if (previous && previous !== id) resetClient(ph);
      ph.identify(id, safe);
    });
  });
}

export function resetPostHogUser(): void {
  run('reset', (ph) => {
    if (currentIdentifiedUser(ph)) resetClient(ph);
  });
}
