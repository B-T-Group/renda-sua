/** @jest-environment jsdom */
import type { HeyCatchEvent } from './heycatchPrivacy';

const mockAnalytics = {
  init: jest.fn(),
  setIdentity: jest.fn(),
  resetIdentity: jest.fn(),
};

jest.mock('@heycatch/sdk', () => ({ analytics: mockAnalytics }));
jest.mock('../config/environment', () => ({
  environment: {
    apiUrl: 'https://prod.api.rendasua.com/api',
    isProduction: true,
  },
}));

type Module = typeof import('./heycatch');

function load(): Module {
  let mod!: Module;
  jest.isolateModules(() => {
    mod = require('./heycatch');
  });
  return mod;
}

describe('HeyCatch web', () => {
  const originalEnv = process.env.NODE_ENV;
  let hc: Module;

  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    hc = load();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('does not initialize during unit tests', () => {
    expect(mockAnalytics.init).not.toHaveBeenCalled();
    hc.identifyHeyCatchUser('user-1');
    hc.resetHeyCatchUser();
    expect(mockAnalytics.setIdentity).not.toHaveBeenCalled();
    expect(mockAnalytics.resetIdentity).not.toHaveBeenCalled();
  });

  it('initializes at module load with masked autocapture', () => {
    process.env.NODE_ENV = 'production';
    load();
    expect(mockAnalytics.init).toHaveBeenCalledTimes(1);
    const config = mockAnalytics.init.mock.calls[0][0];
    expect(config).toEqual(
      expect.objectContaining({
        projectKey: 'hck_pk_MO9WK2fHDyDg29CfGltQuJQ6kAf_RV-4',
        install: { framework: 'react', frameworkVersion: '19', agent: 'other' },
        maskAllText: true,
        maskAllElementAttributes: true,
      })
    );
    expect(config.site).toBeUndefined();
    expect(config.apiHost).toBeUndefined();
    expect(config.tracingHosts).toBeUndefined();
    expect(config.autocapture).toBeUndefined();
  });

  it('identifies only by internal id and deduplicates repeated updates', () => {
    hc.initHeyCatch();
    hc.initHeyCatch();
    expect(mockAnalytics.init).toHaveBeenCalledTimes(1);

    const traits = {
      user_type: 'client',
      country_code: 'CM',
      preferred_language: 'fr',
      email: 'jane@example.com',
    };
    hc.identifyHeyCatchUser('user-1', traits, '2026-12-01T10:00:00Z');
    hc.identifyHeyCatchUser('user-1', traits, '2026-12-01T10:00:00Z');
    expect(mockAnalytics.setIdentity).toHaveBeenCalledTimes(1);
    expect(mockAnalytics.setIdentity).toHaveBeenCalledWith(
      'user-1',
      { user_type: 'client', country_code: 'CM', preferred_language: 'fr' },
      { signup_date: '2026-12-01T10:00:00.000Z' }
    );

    hc.identifyHeyCatchUser('jane@example.com');
    hc.identifyHeyCatchUser('auth0|legacy');
    expect(mockAnalytics.setIdentity).toHaveBeenCalledTimes(1);

    hc.identifyHeyCatchUser('user-2', {
      country_code: 'jane@example.com',
    });
    expect(mockAnalytics.setIdentity).toHaveBeenLastCalledWith(
      'user-2',
      {},
      undefined
    );
  });

  it('resets persisted identities on sign-out and preserves anonymous visitors', () => {
    hc.initHeyCatch();
    hc.resetHeyCatchUser();
    expect(mockAnalytics.resetIdentity).not.toHaveBeenCalled();

    hc.identifyHeyCatchUser('user-1');
    const reloaded = load();
    reloaded.initHeyCatch();
    reloaded.resetHeyCatchUser();
    reloaded.resetHeyCatchUser();
    expect(mockAnalytics.resetIdentity).toHaveBeenCalledTimes(1);

    reloaded.identifyHeyCatchUser('user-1');
    reloaded.resetHeyCatchUser();
    reloaded.identifyHeyCatchUser('user-1');
    expect(mockAnalytics.setIdentity).toHaveBeenCalledTimes(3);
  });

  it('never throws into the app when the SDK fails', () => {
    const warn = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    hc.initHeyCatch();
    mockAnalytics.setIdentity.mockImplementationOnce(() => {
      throw new Error('failed');
    });
    expect(() => hc.identifyHeyCatchUser('user-1')).not.toThrow();
    warn.mockRestore();
  });

  it('scrubs personal data from automatic events before sending', () => {
    hc.initHeyCatch();
    const beforeSend = mockAnalytics.init.mock.calls[0][0].beforeSend as (
      e: HeyCatchEvent | null
    ) => HeyCatchEvent | null;
    const event: HeyCatchEvent = {
      event: '$autocapture',
      properties: {
        token: 'sdk-token',
        distinct_id: 'user-1',
        heycatch_project_key: 'hck_pk_MO9WK2fHDyDg29CfGltQuJQ6kAf_RV-4',
        $current_url:
          'https://rendasua.com/invite/abc123?email=jane@example.com&utm_source=x&utm_campaign=heycatch&utm_content=x#access_token=secret',
        $referrer: '$direct',
        title: 'Jane Doe',
        email: 'jane@example.com',
        note_value: 'Call +237 677 123 456',
        $elements: [
          {
            tag_name: 'a',
            nth_child: 1,
            $el_text: 'Jane Doe',
            attr__href: '/store/1?email=jane@example.com',
            'attr__aria-label': 'Jane Doe',
          },
        ],
        $elements_chain: 'a:text="Jane Doe"',
      },
      $set_once: {
        $initial_current_url: 'https://rendasua.com/?code=secret',
      },
    };
    const result = beforeSend(event);
    expect(result).toEqual({
      event: '$autocapture',
      properties: {
        token: 'sdk-token',
        distinct_id: 'user-1',
        heycatch_project_key: 'hck_pk_MO9WK2fHDyDg29CfGltQuJQ6kAf_RV-4',
        $current_url:
          'https://rendasua.com/invite/[redacted]?utm_source=x&utm_campaign=heycatch&utm_content=x',
        $referrer: '$direct',
        $elements: [{ tag_name: 'a', nth_child: 1, attr__href: '/store/1' }],
        environment: 'development',
        platform: 'web',
      },
      $set_once: { $initial_current_url: 'https://rendasua.com/' },
    });
    expect(beforeSend(null)).toBeNull();

    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(beforeSend({ event: '$pageview', properties: circular })).toEqual(
      expect.objectContaining({ event: '$pageview' })
    );
  });
});
