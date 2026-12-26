import { PostHog } from 'posthog-node';
import { PostHogService } from './posthog.service';

const mockClient = {
  capture: jest.fn(),
  identify: jest.fn(),
  shutdown: jest.fn(),
  on: jest.fn(),
};

jest.mock('posthog-node', () => ({
  PostHog: jest.fn(() => mockClient),
}));

describe('PostHogService', () => {
  const originalEnv = process.env;
  let services: PostHogService[];

  const create = () => {
    const service = new PostHogService();
    services.push(service);
    return service;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.NODE_ENV = 'development';
    delete process.env.DEPLOYMENT_ENV;
    delete process.env.POSTHOG_KEY;
    delete process.env.POSTHOG_HOST;
    process.env.POSTHOG_API_KEY = 'phc_test';
    mockClient.capture.mockImplementation(() => undefined);
    mockClient.identify.mockImplementation(() => undefined);
    mockClient.shutdown.mockResolvedValue(undefined);
    services = [];
  });

  afterEach(async () => {
    for (const service of services) await service.onModuleDestroy();
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it.each(['unconfigured', 'test'])('is a no-op when %s', async (mode) => {
    if (mode === 'test') process.env.NODE_ENV = 'test';
    else delete process.env.POSTHOG_API_KEY;
    const service = create();
    service.capture({ distinctId: 'user-1', event: 'test_event' });
    service.identify('user-1', { user_type: 'client' });
    await service.onModuleDestroy();
    expect(service.isEnabled()).toBe(false);
    expect(PostHog).not.toHaveBeenCalled();
    expect(mockClient.capture).not.toHaveBeenCalled();
    expect(mockClient.identify).not.toHaveBeenCalled();
    expect(mockClient.shutdown).not.toHaveBeenCalled();
  });

  it('captures sanitized events with environment and platform', () => {
    process.env.NODE_ENV = 'production';
    process.env.DEPLOYMENT_ENV = 'development';
    const service = create();
    expect(PostHog).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({ host: 'https://us.i.posthog.com' })
    );
    const orderId = '550e8400-e29b-41d4-a716-446655440000';
    service.capture({
      distinctId: 'user-1',
      event: 'order_paid',
      properties: {
        orderId,
        platform: 'web',
        environment: 'spoofed',
        password: 'secret',
        accessToken: 'abc',
        email: 'person@example.com',
        phone_number: '+237612345678',
        cardNumber: '4242424242424242',
        nested: {
          safe: true,
          contact: 'x',
          noteText: 'person@example.com',
          other: '+237 612 345 678',
        },
        list: ['ok', 'person@example.com', { otp: '1234' }],
      },
    });
    expect(mockClient.capture).toHaveBeenCalledWith({
      distinctId: 'user-1',
      event: 'order_paid',
      properties: {
        orderId,
        source_platform: 'web',
        nested: { safe: true },
        list: ['ok', {}],
        environment: 'development',
        platform: 'backend',
      },
    });
  });

  it('supports a custom host and the alternate key', () => {
    delete process.env.POSTHOG_API_KEY;
    process.env.POSTHOG_KEY = 'phc_alternate';
    process.env.POSTHOG_HOST = 'https://analytics.example.com';
    create();
    expect(PostHog).toHaveBeenCalledWith(
      'phc_alternate',
      expect.objectContaining({ host: 'https://analytics.example.com' })
    );
  });

  it('identifies users with non-personal traits only', () => {
    process.env.DEPLOYMENT_ENV = 'production';
    const service = create();
    service.identify('user-1', {
      user_type: 'business',
      country_code: 'CM',
      preferred_language: 'fr',
      email: 'person@example.com',
    } as never);
    expect(mockClient.identify).toHaveBeenCalledWith({
      distinctId: 'user-1',
      properties: {
        user_type: 'business',
        country_code: 'CM',
        preferred_language: 'fr',
        environment: 'production',
        platform: 'backend',
      },
    });
    service.identify('person@example.com');
    expect(mockClient.identify).toHaveBeenCalledTimes(1);
  });

  it('never sends personal data as a distinct id', () => {
    const service = create();
    service.capture({ distinctId: 'person@example.com', event: 'anonymous' });
    expect(mockClient.capture).toHaveBeenCalledWith({
      event: 'anonymous',
      options: { process_person_profile: false },
      properties: { environment: 'development', platform: 'backend' },
    });
  });

  it('swallows initialization, capture, identify, and shutdown errors', async () => {
    const service = create();
    mockClient.capture.mockImplementation(() => {
      throw new Error('capture');
    });
    mockClient.identify.mockImplementation(() => {
      throw new Error('identify');
    });
    mockClient.shutdown.mockRejectedValue(new Error('shutdown'));
    expect(() =>
      service.capture({ distinctId: 'user-1', event: 'test_event' })
    ).not.toThrow();
    expect(() => service.identify('user-1')).not.toThrow();
    const circular: Record<string, unknown> = { ok: 1 };
    circular['self'] = circular;
    expect(() =>
      service.capture({ event: 'circular', properties: circular })
    ).not.toThrow();
    await expect(service.onModuleDestroy()).resolves.toBeUndefined();

    (PostHog as unknown as jest.Mock).mockImplementationOnce(() => {
      throw new Error('init');
    });
    expect(() => create()).not.toThrow();
    expect(services[services.length - 1].isEnabled()).toBe(false);
  });

  it('flushes once on module destruction and removes signal handlers', async () => {
    const before = process.listenerCount('SIGTERM');
    const service = create();
    expect(process.listenerCount('SIGTERM')).toBe(before + 1);
    await service.onModuleDestroy();
    await service.onModuleDestroy();
    expect(mockClient.shutdown).toHaveBeenCalledTimes(1);
    expect(process.listenerCount('SIGTERM')).toBe(before);
    service.capture({ event: 'after_shutdown' });
    expect(mockClient.capture).not.toHaveBeenCalled();
  });
});
