import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';

const state = vi.hoisted(() => ({
  env: 'prod' as 'prod' | 'dev',
  analytics: {
    init: vi.fn(),
    setIdentity: vi.fn(),
    resetIdentity: vi.fn(),
    trackScreen: vi.fn(),
  },
}));

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  return {
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: async (key: string) => {
      data.delete(key);
    },
    clear: async () => {
      data.clear();
    },
  };
});

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: storage,
}));
vi.mock('@heycatch/sdk', () => ({ analytics: state.analytics }));
vi.mock('../config/auth0', () => ({ getEnvName: () => state.env }));

async function load() {
  vi.resetModules();
  return import('./heycatch');
}

describe('mobile HeyCatch', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    state.env = 'prod';
    await AsyncStorage.clear();
    vi.stubEnv('NODE_ENV', 'production');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('initializes at module load without changing the default host', async () => {
    const hc = await load();
    hc.initHeyCatch();
    expect(state.analytics.init).toHaveBeenCalledTimes(1);
    expect(state.analytics.init).toHaveBeenCalledWith({
      projectKey: 'hck_pk_MO9WK2fHDyDg29CfGltQuJQ6kAf_RV-4',
      install: {
        framework: 'react-native',
        frameworkVersion: '0',
        agent: 'other',
      },
    });
  });

  it('stays inactive during unit tests', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    const hc = await load();
    hc.captureHeyCatchScreen('Home');
    await hc.identifyHeyCatchUser('user-1');
    expect(state.analytics.init).not.toHaveBeenCalled();
    expect(state.analytics.trackScreen).not.toHaveBeenCalled();
    expect(state.analytics.setIdentity).not.toHaveBeenCalled();
  });

  it('tracks each screen change once', async () => {
    const hc = await load();
    hc.captureHeyCatchScreen(undefined);
    hc.captureHeyCatchScreen('Home');
    hc.captureHeyCatchScreen('Home');
    hc.captureHeyCatchScreen('StoreDetail');
    hc.captureHeyCatchScreen('Home');
    expect(state.analytics.trackScreen.mock.calls).toEqual([
      ['Home'],
      ['StoreDetail'],
      ['Home'],
    ]);
  });

  it('identifies with safe traits and resets persisted users on sign-out', async () => {
    const hc = await load();
    await hc.resetHeyCatchUser();
    expect(state.analytics.resetIdentity).not.toHaveBeenCalled();

    await hc.identifyHeyCatchUser('jane@example.com');
    expect(state.analytics.setIdentity).not.toHaveBeenCalled();

    const traits = {
      user_type: 'client',
      country_code: 'CM',
      preferred_language: 'fr',
      email: 'jane@example.com',
    };
    await hc.identifyHeyCatchUser('user-1', traits);
    await hc.identifyHeyCatchUser('user-1', traits);
    expect(state.analytics.setIdentity).toHaveBeenCalledTimes(1);
    expect(state.analytics.setIdentity).toHaveBeenCalledWith('user-1', {
      user_type: 'client',
      country_code: 'CM',
      preferred_language: 'fr',
    });

    expect(await AsyncStorage.getItem('rs_heycatch_identified')).toBe('1');
    const restarted = await load();
    await restarted.resetHeyCatchUser();
    await restarted.resetHeyCatchUser();
    expect(state.analytics.resetIdentity).toHaveBeenCalledTimes(1);

    const order: string[] = [];
    state.analytics.setIdentity.mockImplementation((id: string) => {
      order.push('identify:' + id);
    });
    state.analytics.resetIdentity.mockImplementation(() => {
      order.push('reset');
    });
    await Promise.all([
      restarted.identifyHeyCatchUser('user-2'),
      restarted.resetHeyCatchUser(),
      restarted.identifyHeyCatchUser('user-3'),
    ]);
    expect(order).toEqual(['identify:user-2', 'reset', 'identify:user-3']);
  });

  it('filters HeyCatch events before storage and sending without affecting PostHog', async () => {
    vi.resetModules();
    const core = await import('@posthog/core');
    const base = core.PostHogCoreBase.prototype as unknown as {
      _runBeforeSendOnMessage: (message: unknown) => unknown;
    };
    const transport = core.PostHogCoreStateless.prototype as unknown as {
      sendBatch: (messages: unknown[]) => Promise<unknown>;
    };
    const originalBefore = base._runBeforeSendOnMessage;
    const originalSend = transport.sendBatch;
    const sent = vi.fn(async (_messages: unknown[]) => undefined);
    base._runBeforeSendOnMessage = (message) => message;
    transport.sendBatch = sent;

    try {
      const hc = await import('./heycatch');
      expect(hc.isHeyCatchEnabled()).toBe(true);
      const event = {
        event: '$autocapture',
        properties: {
          distinct_id: 'user-1',
          url: 'rendasua://invite/abc123?email=jane@example.com&code=123456',
          $elements: [
            {
              tag_name: 'Text',
              $el_text: 'Jane Doe',
              attr__accessibilityLabel: 'Call Jane Doe',
            },
          ],
        },
      };

      const hey = { host: 'https://in.heycatch.ai' };
      const expected = {
        event: '$autocapture',
        properties: {
          distinct_id: 'user-1',
          url: 'rendasua://invite/[redacted]',
          $elements: [{ tag_name: 'Text' }],
          environment: 'production',
          platform: 'mobile',
        },
      };
      expect(base._runBeforeSendOnMessage.call(hey, event)).toEqual(expected);
      state.env = 'dev';
      await transport.sendBatch.call(hey, [event]);
      expect(sent).toHaveBeenLastCalledWith([
        {
          ...expected,
          properties: { ...expected.properties, environment: 'development' },
        },
      ]);

      const posthog = { host: 'https://us.i.posthog.com' };
      expect(base._runBeforeSendOnMessage.call(posthog, event)).toBe(event);
      await transport.sendBatch.call(posthog, [event]);
      expect(sent).toHaveBeenLastCalledWith([event]);
    } finally {
      base._runBeforeSendOnMessage = originalBefore;
      transport.sendBatch = originalSend;
    }
  });

  it('filters the CommonJS transport used by the React Native SDK', async () => {
    const { createRequire } = await import('node:module');
    const require = createRequire(__filename);
    const core = require('@posthog/core') as typeof import('@posthog/core');
    const base = core.PostHogCoreBase.prototype as unknown as {
      _runBeforeSendOnMessage: (message: unknown) => unknown;
    };
    const transport = core.PostHogCoreStateless.prototype as unknown as {
      sendBatch: (messages: unknown[]) => Promise<unknown>;
    };
    const originalBefore = base._runBeforeSendOnMessage;
    const originalSend = transport.sendBatch;
    const sent = vi.fn(async (_messages: unknown[]) => undefined);
    base._runBeforeSendOnMessage = (message) => message;
    transport.sendBatch = sent;
    try {
      const hc = await load();
      expect(hc.isHeyCatchEnabled()).toBe(true);
      const event = {
        event: 'Application Opened',
        properties: {
          url: 'rendasua://invite/secret?email=jane@example.com',
          email: 'jane@example.com',
        },
      };
      const hey = { host: 'https://in.heycatch.ai' };
      const expected = {
        event: 'Application Opened',
        properties: {
          url: 'rendasua://invite/[redacted]',
          environment: 'production',
          platform: 'mobile',
        },
      };
      expect(base._runBeforeSendOnMessage.call(hey, event)).toEqual(expected);
      await transport.sendBatch.call(hey, [event]);
      expect(sent).toHaveBeenCalledWith([expected]);
    } finally {
      base._runBeforeSendOnMessage = originalBefore;
      transport.sendBatch = originalSend;
    }
  });

  it('does not start if the privacy filter cannot be installed', async () => {
    vi.resetModules();
    const core = await import('@posthog/core');
    const transport = core.PostHogCoreStateless.prototype as unknown as {
      sendBatch?: unknown;
    };
    const original = transport.sendBatch;
    transport.sendBatch = undefined;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const hc = await import('./heycatch');
      expect(hc.isHeyCatchEnabled()).toBe(false);
      expect(state.analytics.init).not.toHaveBeenCalled();
    } finally {
      transport.sendBatch = original;
      warn.mockRestore();
    }
  });
});
