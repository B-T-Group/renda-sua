import {
  emitAuthSiteEvent,
  serverAuthViewer,
  signupAnalyticsId,
} from '../auth/auth-site-events.helper';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { SiteEventsService } from '../site-events/site-events.service';
import { MerchantAnalyticsService } from './merchant-analytics.service';
import { PostHogService } from './posthog.service';

const flush = async () => {
  for (let i = 0; i < 10; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};

describe('Signup authentication analytics identity', () => {
  it('links pre-verification signup events to the verified user without persisting the analytics id', async () => {
    const hasura = {
      executeMutation: jest.fn().mockResolvedValue({}),
      executeQuery: jest.fn().mockResolvedValue({ site_events: [] }),
    };
    const posthog = { capture: jest.fn(), alias: jest.fn() };
    const service = new SiteEventsService(
      hasura as never,
      posthog as unknown as PostHogService
    );
    const attempt = 'attempt-1234567890';
    const anonymous = signupAnalyticsId(attempt)!;

    emitAuthSiteEvent(
      service,
      'auth_code_sent',
      'web' as never,
      { context: 'signup' },
      serverAuthViewer(),
      attempt
    );
    await flush();
    emitAuthSiteEvent(
      service,
      'auth_code_sent',
      'web' as never,
      { context: 'signup', is_resend: true },
      serverAuthViewer(),
      attempt
    );
    await flush();
    emitAuthSiteEvent(
      service,
      'auth_code_verified',
      'web' as never,
      { context: 'signup' },
      serverAuthViewer('user-1'),
      attempt
    );
    await flush();

    expect(anonymous).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/
    );
    expect(anonymous).not.toBe(signupAnalyticsId('another-attempt'));
    expect(posthog.capture.mock.calls.map((c) => c[0].distinctId)).toEqual([
      anonymous,
      anonymous,
      'user-1',
    ]);
    expect(posthog.alias).toHaveBeenCalledWith('user-1', anonymous);
    const persisted = JSON.stringify(hasura.executeMutation.mock.calls);
    expect(persisted).not.toContain(anonymous);
    expect(persisted).not.toContain(attempt);
  });
});

describe('MerchantAnalyticsService', () => {
  let enabled: boolean;
  let active: number;
  let fifth: string;
  let country: string;
  let hasura: { executeQuery: jest.Mock };
  let posthog: { capture: jest.Mock; isEnabled: () => boolean };
  let service: MerchantAnalyticsService;

  beforeEach(() => {
    enabled = true;
    active = 1;
    fifth = 'item-5';
    country = 'CM';
    hasura = {
      executeQuery: jest.fn().mockImplementation(async () => ({
        businesses_by_pk: {
          id: 'business-1',
          user_id: 'owner-1',
          user: { country },
        },
        total: { aggregate: { count: active } },
        active: { aggregate: { count: active } },
        threshold: active >= 5 ? [{ id: fifth }] : [],
        supported_payment_systems: [{ name: 'mtn', country: 'CM' }],
      })),
    };
    posthog = { capture: jest.fn(), isEnabled: () => enabled };
    service = new MerchantAnalyticsService(
      hasura as unknown as HasuraSystemService,
      posthog as unknown as PostHogService
    );
  });

  const create = (
    listingId: string,
    listingType: 'product' | 'rental' = 'product'
  ) =>
    service.listingCreated({
      businessId: 'business-1',
      listingId,
      listingType,
    });
  const events = () => posthog.capture.mock.calls.map((c) => c[0].event);

  it('records the first listing for the business owner', async () => {
    create('item-1');
    await flush();
    expect(posthog.capture).toHaveBeenCalledWith({
      distinctId: 'owner-1',
      event: 'listing_created',
      properties: expect.objectContaining({
        listing_id: 'item-1',
        business_id: 'business-1',
        listing_type: 'product',
        country_code: 'CM',
        active_item_count: 1,
        is_first_listing: true,
      }),
    });
    expect(hasura.executeQuery).toHaveBeenCalledTimes(1);
  });

  it('records the fifth-item milestone once', async () => {
    active = 5;
    create('item-5');
    create('item-5');
    await flush();
    expect(events()).toEqual([
      'listing_created',
      'business_reached_5_items',
      'listing_created',
    ]);
    expect(posthog.capture.mock.calls[1][0].properties).toEqual(
      expect.objectContaining({ boost_eligible: true, payment_supported: true })
    );
  });

  it('marks the milestone as not boost eligible without supported payments', async () => {
    active = 5;
    country = 'SN';
    create('item-5');
    await flush();
    expect(posthog.capture.mock.calls[1][0].properties).toEqual(
      expect.objectContaining({ boost_eligible: false })
    );
  });

  it('does not count rentals toward the product milestone', async () => {
    active = 5;
    create('item-5', 'rental');
    await flush();
    expect(events()).toEqual(['listing_created']);
  });

  it('does no database work when PostHog is disabled', async () => {
    enabled = false;
    create('item-1');
    await flush();
    expect(hasura.executeQuery).not.toHaveBeenCalled();
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it('swallows analytics query failures and continues with later listings', async () => {
    hasura.executeQuery.mockRejectedValueOnce(new Error('db unavailable'));
    expect(() => create('item-1')).not.toThrow();
    create('item-2');
    await flush();
    expect(events()).toEqual(['listing_created']);
  });
});
