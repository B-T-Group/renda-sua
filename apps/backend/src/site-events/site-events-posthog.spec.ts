import {
  emitAuthSiteEvent,
  serverAuthViewer,
} from '../auth/auth-site-events.helper';
import { PostHogService } from '../posthog/posthog.service';
import { emitServerSiteEvent } from './server-site-events.helper';
import { SiteEventsService } from './site-events.service';

describe('Site events forwarding to PostHog', () => {
  let hasura: { executeMutation: jest.Mock; executeQuery: jest.Mock };
  let posthog: { capture: jest.Mock };
  let service: SiteEventsService;

  beforeEach(() => {
    hasura = {
      executeMutation: jest.fn().mockResolvedValue({}),
      executeQuery: jest.fn().mockResolvedValue({ site_events: [] }),
    };
    posthog = { capture: jest.fn() };
    service = new SiteEventsService(
      hasura as never,
      posthog as unknown as PostHogService
    );
  });

  it('forwards events emitted by the server helper', async () => {
    emitServerSiteEvent(service, 'agent.claim_funds_check', {
      orderId: 'order-123',
      userId: 'user-1',
      email: 'person@example.com',
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(posthog.capture).toHaveBeenCalledTimes(1);
    expect(posthog.capture).toHaveBeenCalledWith({
      distinctId: 'user-1',
      event: 'agent.claim_funds_check',
      properties: { orderId: 'order-123', userId: 'user-1' },
    });
  });

  it('uses a session id for anonymous server events', async () => {
    await service.trackEvent(
      {
        eventType: 'agent.claim_funds_check',
        metadata: { sessionId: 'session-abc' },
      },
      { viewerType: 'server', viewerId: 'system', jwtVerified: false }
    );
    expect(posthog.capture).toHaveBeenCalledWith(
      expect.objectContaining({ distinctId: 'session-abc' })
    );
  });

  it('forwards server authentication events for the user', async () => {
    emitAuthSiteEvent(
      service,
      'auth_code_verified',
      'web' as never,
      { channel: 'email' },
      serverAuthViewer('user-2')
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(posthog.capture).toHaveBeenCalledWith({
      distinctId: 'user-2',
      event: 'auth_code_verified',
      properties: { source: 'server', platform: 'web', channel: 'email' },
    });
  });

  it('does not duplicate client events that clients send directly', async () => {
    await service.trackEvent(
      {
        eventType: 'search.results_shown',
        metadata: { source: 'server' },
      },
      { viewerType: 'user', viewerId: 'user-1', jwtVerified: true }
    );
    expect(hasura.executeMutation).toHaveBeenCalledTimes(1);
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it('does not fail when PostHog throws', async () => {
    posthog.capture.mockImplementation(() => {
      throw new Error('unavailable');
    });
    await expect(
      service.trackEvent(
        { eventType: 'agent.claim_funds_check', metadata: {} },
        { viewerType: 'server', viewerId: 'system', jwtVerified: false }
      )
    ).resolves.toBeUndefined();
  });

  it('does not forward events that failed to persist', async () => {
    hasura.executeMutation.mockRejectedValue(new Error('db'));
    await service.trackEvent(
      { eventType: 'agent.claim_funds_check', metadata: {} },
      { viewerType: 'server', viewerId: 'system', jwtVerified: false }
    );
    expect(posthog.capture).not.toHaveBeenCalled();
  });
});
