import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  env: 'prod' as 'prod' | 'dev' | 'local',
  key: 'phc_test',
  listeners: [] as Array<() => void>,
  constructor: vi.fn(),
  identified: false,
  distinctId: 'anonymous',
  client: {
    ready: vi.fn(),
    register: vi.fn(),
    capture: vi.fn(),
    screen: vi.fn(),
    identify: vi.fn(),
    reset: vi.fn(),
    getDistinctId: vi.fn(),
    getPersistedProperty: vi.fn(),
  },
}));

vi.mock('../config/posthogConfig', () => ({
  get POSTHOG_KEY() {
    return state.key;
  },
  POSTHOG_HOST: 'https://us.i.posthog.com',
}));
vi.mock('../config/auth0', () => ({ getEnvName: () => state.env }));
vi.mock('../config/envSwitch', () => ({
  registerEnvChangeListener: (listener: () => void) => {
    state.listeners.push(listener);
    return () => undefined;
  },
}));
vi.mock('posthog-react-native', () => ({
  default: class {
    constructor(...args: unknown[]) {
      state.constructor(...args);
      return state.client;
    }
  },
}));

async function load() {
  vi.resetModules();
  return import('./posthog');
}

describe('mobile PostHog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NODE_ENV', 'production');
    state.env = 'prod';
    state.key = 'phc_test';
    state.listeners = [];
    state.identified = false;
    state.distinctId = 'anonymous';
    state.client.ready.mockResolvedValue(undefined);
    state.client.register.mockResolvedValue(undefined);
    state.client.screen.mockResolvedValue(undefined);
    state.client.capture.mockImplementation(() => undefined);
    state.client.getPersistedProperty.mockImplementation(() =>
      state.identified ? 'identified' : 'anonymous'
    );
    state.client.getDistinctId.mockImplementation(() => state.distinctId);
    state.client.identify.mockImplementation((id: string) => {
      state.identified = true;
      state.distinctId = id;
    });
    state.client.reset.mockImplementation(() => {
      state.identified = false;
      state.distinctId = 'anonymous';
    });
  });

  it('is disabled in tests and without a key', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    let ph = await load();
    ph.initPostHog();
    ph.capturePostHogEvent('ignored');
    expect(state.constructor).not.toHaveBeenCalled();

    vi.stubEnv('NODE_ENV', 'production');
    state.key = '';
    ph = await load();
    ph.initPostHog();
    ph.capturePostHogEvent('ignored');
    expect(state.constructor).not.toHaveBeenCalled();
  });

  it('uses AsyncStorage and sends sanitized events with environment tags', async () => {
    state.env = 'dev';
    const ph = await load();
    ph.capturePostHogEvent('queued');
    ph.initPostHog();
    ph.initPostHog();
    await vi.waitFor(() => expect(state.client.capture).toHaveBeenCalledTimes(1));

    expect(state.constructor).toHaveBeenCalledTimes(1);
    const options = state.constructor.mock.calls[0][1];
    expect(state.constructor.mock.calls[0][0]).toBe('phc_test');
    expect(options).toMatchObject({
      host: 'https://us.i.posthog.com',
      personProfiles: 'identified_only',
      enableSessionReplay: false,
      customStorage: {
        getItem: expect.any(Function),
        setItem: expect.any(Function),
      },
    });

    ph.capturePostHogEvent('order_viewed', {
      orderId: 'order-1',
      email: 'person@example.com',
      phone_number: '+237612345678',
      accessToken: 'secret',
    });
    expect(state.client.capture).toHaveBeenLastCalledWith('order_viewed', {
      orderId: 'order-1',
      environment: 'development',
      platform: 'mobile',
    });

    state.env = 'prod';
    state.listeners.forEach((listener) => listener());
    expect(state.client.register).toHaveBeenLastCalledWith({
      environment: 'production',
      platform: 'mobile',
    });
    expect(
      options.before_send({
        event: 'Application Opened',
        properties: { $deeplink: 'rendasua://login?token=secret' },
      }).properties
    ).toEqual({
      $deeplink: 'rendasua://login',
      environment: 'production',
      platform: 'mobile',
    });
  });

  it('tracks screen changes once and identifies and resets users', async () => {
    const ph = await load();
    ph.initPostHog();
    await vi.waitFor(() => expect(state.client.register).toHaveBeenCalled());
    await Promise.resolve();

    ph.capturePostHogScreen('Home');
    ph.capturePostHogScreen('Home');
    ph.capturePostHogScreen('Orders');
    expect(state.client.screen).toHaveBeenCalledTimes(2);
    expect(state.client.screen).toHaveBeenLastCalledWith('Orders', {
      previous_screen: 'Home',
    });

    ph.resetPostHogUser();
    expect(state.client.reset).not.toHaveBeenCalled();

    ph.identifyPostHogUser('user-1', {
      user_type: 'client',
      country_code: 'CM',
      preferred_language: 'fr',
      email: 'person@example.com',
    } as never);
    expect(state.client.identify).toHaveBeenCalledWith('user-1', {
      user_type: 'client',
      country_code: 'CM',
      preferred_language: 'fr',
    });

    ph.identifyPostHogUser('user-2');
    expect(state.client.reset).toHaveBeenCalledTimes(1);
    ph.resetPostHogUser();
    expect(state.client.reset).toHaveBeenCalledTimes(2);

    state.client.capture.mockImplementation(() => {
      throw new Error('failed');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(() => ph.capturePostHogEvent('failure')).not.toThrow();
    warn.mockRestore();
  });
});
