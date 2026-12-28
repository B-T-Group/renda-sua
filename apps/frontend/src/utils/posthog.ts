import type { PostHog } from 'posthog-js';
import { environment } from '../config/environment';
import { safeAnalyticsId, sanitizeAnalyticsProperties } from './posthogPrivacy';

export interface PostHogUserTraits {
  user_type?: string | null;
  country_code?: string | null;
  preferred_language?: string | null;
}

let client: PostHog | null = null;
let loading = false;
let queue: Array<(ph: PostHog) => void> = [];
let identifiedUser: string | null = null;
let lastPageView: string | null = null;
let superProperties: Record<string, string> = {};

const MAX_QUEUE = 100;

function isLocalHost(): boolean {
  const host = window.location.hostname;
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '::1' ||
    host.endsWith('.localhost')
  );
}

function isTest(): boolean {
  return process.env.NODE_ENV === 'test';
}

function analyticsEnvironment(): 'development' | 'production' {
  const host = window.location.hostname;
  if (
    isLocalHost() ||
    host.startsWith('dev.') ||
    environment.apiUrl.includes('dev.api.rendasua.com')
  ) {
    return 'development';
  }
  return environment.isProduction ? 'production' : 'development';
}

function warn(action: string): void {
  console.warn(`PostHog ${action} failed`);
}

/** Keeps the path and safe campaign parameters; removes credentials and personal data. */
export function sanitizePostHogUrl(value: string): string {
  try {
    const isAbsolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
    const url = new URL(value, window.location.origin);
    const path = url.pathname
      .split('/')
      .map((segment) => {
        let decoded = segment;
        try {
          decoded = decodeURIComponent(segment);
        } catch {
          return '[redacted]';
        }
        if (
          decoded.includes('@') ||
          /^eyJ[A-Za-z0-9_-]+\./.test(decoded) ||
          (/^[A-Za-z0-9_-]{40,}$/.test(decoded) &&
            !/^[0-9a-f-]{36}$/i.test(decoded))
        ) {
          return '[redacted]';
        }
        return segment;
      })
      .join('/')
      .replace(/(\/secret-refresh\/)[^/]+/gi, '$1[redacted]');
    const params = new URLSearchParams();
    for (const key of [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
    ]) {
      const v = url.searchParams.get(key);
      if (v && sanitizeAnalyticsProperties({ [key]: v })[key] !== undefined) {
        params.set(key, v);
      }
    }
    const query = params.toString();
    return `${isAbsolute ? url.origin : ''}${path}${query ? '?' + query : ''}`;
  } catch {
    return '';
  }
}

function scrubAutomaticProperties(
  properties: Record<string, unknown> | undefined,
  depth = 0
): void {
  if (!properties || depth > 3) return;
  for (const [key, value] of Object.entries(properties)) {
    if (key === '$snapshot_data') continue;
    if (typeof value === 'string') {
      if (
        /(url|referrer|href|pathname)$/i.test(key) ||
        /^https?:\/\//i.test(key === 'title' ? '' : value)
      ) {
        if (value !== '$direct') {
          properties[key] = sanitizePostHogUrl(value);
        }
      } else if (
        key !== 'token' &&
        key !== 'distinct_id' &&
        /[^\s@]+@[^\s@]+\.[^\s@]+/.test(value)
      ) {
        delete properties[key];
      }
    } else if (
      value &&
      typeof value === 'object' &&
      (key === '$set' ||
        key === '$set_once' ||
        key === '$elements' ||
        Array.isArray(value))
    ) {
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item === 'object') {
            scrubAutomaticProperties(
              item as Record<string, unknown>,
              depth + 1
            );
          }
        }
      } else {
        scrubAutomaticProperties(value as Record<string, unknown>, depth + 1);
      }
    }
  }
}

function run(action: string, fn: (ph: PostHog) => void): void {
  try {
    if (client) {
      fn(client);
      return;
    }
    if (!loading) initPostHog();
    if (loading && queue.length < MAX_QUEUE) {
      queue.push((ph) => {
        try {
          fn(ph);
        } catch {
          warn(action);
        }
      });
    }
  } catch {
    warn(action);
  }
}

export function initPostHog(): void {
  try {
    if (client || loading || typeof window === 'undefined' || isTest()) return;
    const key = environment.posthogKey?.trim();
    if (!key) return;
    // Avoid local development noise unless a developer explicitly sets the key.
    if (isLocalHost() && !process.env.REACT_APP_POSTHOG_KEY?.trim()) return;

    superProperties = {
      environment: analyticsEnvironment(),
      platform: 'web',
    };
    loading = true;
    void import('posthog-js')
      .then((mod) => {
        const ph = mod.default;
        ph.init(key, {
          api_host: environment.posthogHost || 'https://v.rendasua.com',
          // Managed reverse proxy: links in the PostHog UI must point back to PostHog.
          ui_host: 'https://us.posthog.com',
          defaults: '2026-08-30',
          person_profiles: 'identified_only',
          capture_pageview: false,
          capture_pageleave: true,
          autocapture: true,
          mask_all_text: true,
          mask_all_element_attributes: true,
          disable_capture_url_hashes: true,
          disable_surveys: true,
          enable_recording_console_log: false,
          session_recording: {
            maskAllInputs: true,
            maskTextSelector: '*',
            blockSelector:
              'input[type="file"], iframe, img, video, canvas, .ph-no-capture',
            maskAttributeFn: (name, value) => {
              if (name === 'href' || name === 'src' || name === 'action') {
                return sanitizePostHogUrl(value);
              }
              if (
                name === 'title' ||
                name === 'alt' ||
                name === 'aria-label' ||
                name === 'placeholder' ||
                name === 'value'
              ) {
                return '';
              }
              return value;
            },
            recordHeaders: false,
            recordBody: false,
            streamNetworkBody: false,
            // Keep replay from capturing page JSON-LD (defaults 2026-08-30 turns it on).
            captureJsonLd: false,
            maskCapturedNetworkRequestFn: (request) => ({
              ...request,
              name: sanitizePostHogUrl(request.name),
              requestHeaders: undefined,
              requestBody: null,
              responseHeaders: undefined,
              responseBody: null,
            }),
          },
          before_send: (event) => {
            if (!event) return event;
            try {
              scrubAutomaticProperties(event.properties);
              scrubAutomaticProperties(event.$set);
              scrubAutomaticProperties(event.$set_once);
              if (event.event === '$snapshot') {
                const snapshots = event.properties?.['$snapshot_data'];
                const list = Array.isArray(snapshots) ? snapshots : [snapshots];
                for (const snapshot of list) {
                  const data = snapshot?.data;
                  if (data && typeof data.href === 'string') {
                    data.href = sanitizePostHogUrl(data.href);
                  }
                }
              }
              return event;
            } catch {
              return null;
            }
          },
        });
        ph.register(superProperties);
        client = ph;
        loading = false;
        const pending = queue;
        queue = [];
        for (const fn of pending) fn(ph);
      })
      .catch(() => {
        loading = false;
        queue = [];
        warn('initialization');
      });
  } catch {
    loading = false;
    queue = [];
    warn('initialization');
  }
}

export function capturePostHogPageView(url: string): void {
  try {
    const safeUrl = sanitizePostHogUrl(url);
    if (!safeUrl || safeUrl === lastPageView) return;
    lastPageView = safeUrl;
    let pathname = safeUrl;
    try {
      pathname = new URL(safeUrl, window.location.origin).pathname;
    } catch {
      // Keep the sanitized value.
    }
    run('page view', (ph) => {
      ph.capture('$pageview', {
        $current_url: safeUrl,
        $pathname: pathname,
      });
    });
  } catch {
    warn('page view');
  }
}

export function identifyPostHogUser(
  userId: string,
  traits: PostHogUserTraits = {}
): void {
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
    run('identify', (ph) => {
      const previous =
        identifiedUser ||
        (typeof ph.get_property('$user_id') === 'string'
          ? (ph.get_property('$user_id') as string)
          : null);
      if (previous && previous !== id) {
        ph.reset();
        ph.register(superProperties);
      }
      ph.identify(id, safe);
      identifiedUser = id;
    });
  } catch {
    warn('identify');
  }
}

export function resetPostHogUser(): void {
  try {
    if (!client && !loading) return;
    run('reset', (ph) => {
      ph.reset();
      ph.register(superProperties);
      identifiedUser = null;
    });
  } catch {
    warn('reset');
  }
}

/** Clears a persisted signed-in identity without discarding anonymous activity. */
export function resetPostHogUserIfIdentified(): void {
  run('reset', (ph) => {
    if (identifiedUser || ph.get_property('$user_id')) {
      ph.reset();
      ph.register(superProperties);
      identifiedUser = null;
    }
  });
}

export function capturePostHogEvent(
  event: string,
  props?: Record<string, unknown>
): void {
  try {
    const properties = sanitizeAnalyticsProperties(props);
    delete properties['platform'];
    run('capture', (ph) => {
      ph.capture(event, { ...properties, ...superProperties });
    });
  } catch {
    warn('capture');
  }
}
