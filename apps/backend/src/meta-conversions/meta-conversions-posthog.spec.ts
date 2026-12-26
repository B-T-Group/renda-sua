import { PostHogService } from '../posthog/posthog.service';
import { MetaConversionsService } from './meta-conversions.service';

describe('Meta conversions forwarding to PostHog', () => {
  const order = {
    id: 'order-1',
    order_number: '12345678',
    total_amount: 2500,
    currency: 'XAF',
    payer_country: 'CM',
    order_items: [{ business_inventory_id: 'item-1', quantity: 2 }],
    client: {
      user_id: 'user-1',
      user: { email: 'person@example.com', phone_number: '+237612345678' },
    },
  };

  function setup(metaEnabled: boolean) {
    const client = {
      isConfigured: jest.fn().mockReturnValue(metaEnabled),
      sendEvents: jest.fn().mockResolvedValue(undefined),
      getTestEventCode: jest.fn(),
    };
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({ orders_by_pk: order }),
    };
    const posthog = {
      isEnabled: jest.fn().mockReturnValue(true),
      capture: jest.fn(),
      identify: jest.fn(),
    };
    const service = new MetaConversionsService(
      client as never,
      hasura as never,
      posthog as unknown as PostHogService
    );
    return { service, client, hasura, posthog };
  }

  it('records registration independently of Meta without personal data', async () => {
    const { service, posthog } = setup(false);
    await service.trackCompleteRegistrationSafe({
      eventId: 'registration-user-1',
      actionSource: 'website',
      userType: 'client',
      externalId: 'user-1',
      email: 'person@example.com',
      phone: '+237612345678',
    });
    expect(posthog.identify).toHaveBeenCalledWith('user-1', {
      user_type: 'client',
    });
    expect(posthog.capture).toHaveBeenCalledWith({
      distinctId: 'user-1',
      event: 'user_signed_up',
      properties: { user_type: 'client', action_source: 'website' },
    });
  });

  it.each([false, true])(
    'records a paid order once when Meta enabled is %s',
    async (metaEnabled) => {
      const { service, posthog, hasura, client } = setup(metaEnabled);
      await service.trackPurchaseSafe('order-1');
      expect(hasura.executeQuery).toHaveBeenCalledTimes(1);
      expect(posthog.capture).toHaveBeenCalledTimes(1);
      expect(posthog.capture).toHaveBeenCalledWith({
        distinctId: 'user-1',
        event: 'order_paid',
        properties: {
          orderId: 'order-1',
          value: 2500,
          currency: 'XAF',
          country_code: 'CM',
          num_items: 2,
          action_source: 'website',
        },
      });
      expect(client.sendEvents).toHaveBeenCalledTimes(metaEnabled ? 1 : 0);
    }
  );

  it('still sends Meta registration when PostHog throws', async () => {
    const { service, posthog, client } = setup(true);
    posthog.capture.mockImplementation(() => {
      throw new Error('unavailable');
    });
    await service.trackCompleteRegistrationSafe({
      eventId: 'registration-user-1',
      actionSource: 'website',
      userType: 'client',
      externalId: 'user-1',
    });
    expect(client.sendEvents).toHaveBeenCalledTimes(1);
  });
});
