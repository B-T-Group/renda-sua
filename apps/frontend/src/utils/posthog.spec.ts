const mockPh = {
  init: jest.fn(),
  register: jest.fn(),
  capture: jest.fn(),
  identify: jest.fn(),
  reset: jest.fn(),
  get_property: jest.fn(),
};

jest.mock('posthog-js', () => ({ __esModule: true, default: mockPh }));

const mockEnvironment = {
  posthogKey: 'phc_test',
  posthogHost: 'https://v.rendasua.com',
  apiUrl: 'https://prod.api.rendasua.com/api',
  isProduction: true,
};

jest.mock('../config/environment', () => ({ environment: mockEnvironment }));

type Helper = typeof import('./posthog');

describe('PostHog web analytics', () => {
  const originalEnv = process.env;
  let ph: Helper;

  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    process.env = { ...originalEnv, NODE_ENV: 'production' };
    delete process.env.REACT_APP_POSTHOG_KEY;
    mockEnvironment.posthogKey = 'phc_test';
    mockEnvironment.apiUrl = 'https://prod.api.rendasua.com/api';
    mockEnvironment.isProduction = true;
    mockPh.get_property.mockReturnValue(undefined);
    mockPh.capture.mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    ph = require('./posthog');
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('does nothing in tests, without a key, or on localhost by default', async () => {
    ph.initPostHog();
    ph.capturePostHogEvent('ignored');
    await flush();
    expect(mockPh.init).not.toHaveBeenCalled();

    process.env.REACT_APP_POSTHOG_KEY = 'phc_test';
    process.env.NODE_ENV = 'test';
    ph.initPostHog();
    await flush();
    expect(mockPh.init).not.toHaveBeenCalled();

    process.env.NODE_ENV = 'production';
    mockEnvironment.posthogKey = '';
    ph.initPostHog();
    await flush();
    expect(mockPh.init).not.toHaveBeenCalled();
    expect(mockPh.capture).not.toHaveBeenCalled();
  });

  it('initializes once with privacy settings and flushes queued events', async () => {
    process.env.REACT_APP_POSTHOG_KEY = 'phc_test';
    ph.initPostHog();
    ph.initPostHog();
    ph.capturePostHogEvent('cart_added', {
      itemId: 'item-1',
      email: 'person@example.com',
      phone: '+237612345678',
      token: 'secret',
      platform: 'other',
    });
    await flush();

    expect(mockPh.init).toHaveBeenCalledTimes(1);
    expect(mockPh.init).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({
        api_host: 'https://v.rendasua.com',
        ui_host: 'https://us.posthog.com',
        defaults: '2026-08-30',
        person_profiles: 'identified_only',
        capture_pageview: false,
        capture_pageleave: true,
        autocapture: true,
        session_recording: expect.objectContaining({
          maskAllInputs: true,
          recordBody: false,
          streamNetworkBody: false,
          captureJsonLd: false,
        }),
      })
    );
    expect(mockPh.register).toHaveBeenCalledWith({
      environment: 'development',
      platform: 'web',
    });
    expect(mockPh.capture).toHaveBeenCalledWith('cart_added', {
      itemId: 'item-1',
      environment: 'development',
      platform: 'web',
    });
  });

  it('deduplicates page views and removes sensitive URL data', async () => {
    process.env.REACT_APP_POSTHOG_KEY = 'phc_test';
    const url =
      'https://rendasua.com/items?token=secret&utm_source=newsletter#access_token=abc';
    ph.capturePostHogPageView(url);
    ph.capturePostHogPageView(url);
    ph.capturePostHogPageView('https://rendasua.com/cart');
    await flush();

    expect(mockPh.capture).toHaveBeenCalledTimes(2);
    expect(mockPh.capture).toHaveBeenNthCalledWith(1, '$pageview', {
      $current_url: 'https://rendasua.com/items?utm_source=newsletter',
      $pathname: '/items',
    });
    expect(mockPh.capture).toHaveBeenNthCalledWith(2, '$pageview', {
      $current_url: 'https://rendasua.com/cart',
      $pathname: '/cart',
    });

    const config = mockPh.init.mock.calls[0][1];
    const event = config.before_send({
      event: '$autocapture',
      properties: {
        token: 'phc_test',
        $current_url: 'https://rendasua.com/reset?code=123456',
        $referrer: '$direct',
        note: 'person@example.com',
      },
    });
    expect(event.properties).toEqual({
      token: 'phc_test',
      $current_url: 'https://rendasua.com/reset',
      $referrer: '$direct',
    });
  });

  it('identifies with safe traits, switches users, and resets on logout', async () => {
    process.env.REACT_APP_POSTHOG_KEY = 'phc_test';
    ph.identifyPostHogUser('user-1', {
      user_type: 'client',
      country_code: 'CA',
      preferred_language: 'en',
      email: 'person@example.com',
    } as never);
    await flush();
    expect(mockPh.identify).toHaveBeenCalledWith('user-1', {
      user_type: 'client',
      country_code: 'CA',
      preferred_language: 'en',
    });

    ph.identifyPostHogUser('user-2');
    expect(mockPh.reset).toHaveBeenCalledTimes(1);
    expect(mockPh.identify).toHaveBeenLastCalledWith('user-2', {});

    ph.resetPostHogUser();
    expect(mockPh.reset).toHaveBeenCalledTimes(2);
    expect(mockPh.register).toHaveBeenLastCalledWith({
      environment: 'development',
      platform: 'web',
    });
  });

  it('never throws when the SDK fails', async () => {
    process.env.REACT_APP_POSTHOG_KEY = 'phc_test';
    ph.initPostHog();
    await flush();
    mockPh.capture.mockImplementation(() => {
      throw new Error('failed');
    });
    expect(() => ph.capturePostHogEvent('event')).not.toThrow();
    expect(() =>
      ph.capturePostHogPageView('https://rendasua.com/')
    ).not.toThrow();
  });
});
