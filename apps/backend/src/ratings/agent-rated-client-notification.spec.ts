import { RatingsService } from './ratings.service';
import { RatedEntityType, RatingType } from './dto/create-rating.dto';

const { NotificationsService } = jest.requireActual(
  '../notifications/notifications.service'
);

const flush = () => new Promise((resolve) => setImmediate(resolve));

function setup(
  options: { language?: string | null; pushEnabled?: boolean } = {}
) {
  let savedRating: any = null;
  const messages = new Map<string, any>();
  const order = {
    id: 'order-1',
    order_number: '30141783',
    client_id: 'client-1',
    business_id: 'business-1',
    assigned_agent_id: 'agent-1',
    current_status: 'complete',
    created_at: '2026-12-01T00:00:00Z',
    completed_at: '2026-12-01T00:00:00Z',
    order_items: [{ item_id: 'item-1', item_name: 'Item' }],
  };
  const agent = {
    id: 'user-agent',
    first_name: 'A',
    last_name: 'Gent',
    agent: { id: 'agent-1' },
  };
  const client = {
    id: 'user-client',
    first_name: 'C',
    last_name: 'Lient',
    client: { id: 'client-1' },
  };
  const env = {
    profile: agent as any,
    pushEnabled: options.pushEnabled ?? true,
  };

  const executeQuery = jest.fn(async (query: string) => {
    if (query.includes('GetOrder(')) return { orders_by_pk: order };
    if (query.includes('GetUserProfile')) return { users_by_pk: env.profile };
    if (query.includes('GetExistingRating'))
      return { ratings: savedRating ? [savedRating] : [] };
    if (query.includes('Validate'))
      return { clients_by_pk: { id: 'client-1' } };
    if (query.includes('AgentRatedClientRecipient'))
      return {
        clients_by_pk: {
          user_id: 'user-client',
          user: {
            preferred_language:
              options.language === undefined ? 'en' : options.language,
          },
        },
      };
    if (query.includes('RatedAgentRecipient'))
      return { agents_by_pk: { user_id: 'user-agent' } };
    if (query.includes('RatedItemRecipient'))
      return { items_by_pk: { business: { user_id: 'user-business' } } };
    if (query.includes('RatingRecipientLanguage'))
      return { users_by_pk: { preferred_language: 'en' } };
    return {};
  });
  const executeMutation = jest.fn(async (mutation: string, vars: any) => {
    if (mutation.includes('mutation CreateRating')) {
      savedRating = { id: 'rating-1', ...vars.rating };
      return { insert_ratings_one: savedRating };
    }
    if (mutation.includes('InsertAgentRatedClientNotice')) {
      const key = vars.object.notice_idempotency_key;
      if (messages.has(key)) return { insert_user_messages_one: null };
      messages.set(key, vars.object);
      return { insert_user_messages_one: { id: 'message-' + messages.size } };
    }
    throw new Error('Unexpected mutation');
  });
  const hasura = { executeQuery, executeMutation };
  const notifications = Object.create(NotificationsService.prototype) as any;
  notifications.hasuraSystemService = hasura;
  notifications.configService = { get: () => ({ enabled: env.pushEnabled }) };
  notifications.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  notifications.sendPushNotificationByUserId = jest.fn(async () => ({
    webSent: 1,
    expoSent: 1,
  }));
  const ratings = new RatingsService(hasura as any, notifications, {
    get: () => ({ itemRatingDelayDays: 7 }),
  } as any);
  return {
    ratings,
    notifications,
    messages,
    env,
    order,
    client,
    agent,
    hasura,
  };
}

const dto = {
  orderId: 'order-1',
  ratingType: RatingType.AGENT_TO_CLIENT,
  ratedEntityType: RatedEntityType.CLIENT,
  ratedEntityId: 'client-1',
  rating: 4,
  comment: 'Private agent comment',
};

describe('agent rating notifies the client', () => {
  it.each([
    [
      'en',
      'You got a new rating',
      'Your delivery agent rated your order #30141783.',
    ],
    [
      'fr',
      'Vous avez reçu une note',
      'Votre livreur a noté votre commande n° 30141783.',
    ],
    [
      null,
      'Vous avez reçu une note',
      'Votre livreur a noté votre commande n° 30141783.',
    ],
  ])(
    'sends one localized in-app notice and push (%s)',
    async (language, title, body) => {
      const t = setup({ language });
      await t.ratings.createRating(dto, 'user-agent');
      await flush();

      expect([...t.messages.values()]).toEqual([
        expect.objectContaining({
          user_id: 'user-client',
          entity_type: 'order',
          entity_id: 'order-1',
          message_type: 'AGENT_RATED_CLIENT',
          message: [title, body].join('\n'),
          is_immutable: true,
          notice_idempotency_key: 'agent_rated_client:rating-1',
        }),
      ]);
      expect(
        t.notifications.sendPushNotificationByUserId
      ).toHaveBeenCalledTimes(1);
      expect(t.notifications.sendPushNotificationByUserId).toHaveBeenCalledWith(
        'user-client',
        title,
        body,
        expect.objectContaining({
          type: 'agent_rated_client',
          url: '/orders/order-1',
          orderId: 'order-1',
          persona: 'client',
        })
      );
      const delivered = JSON.stringify([
        [...t.messages.values()],
        t.notifications.sendPushNotificationByUserId.mock.calls,
      ]);
      expect(delivered).not.toContain('Private agent comment');
      expect(delivered).not.toContain('user-business');
    }
  );

  it('does not resend when the rating is retried or the notification is replayed', async () => {
    const t = setup();
    await t.ratings.createRating(dto, 'user-agent');
    await flush();
    await expect(t.ratings.createRating(dto, 'user-agent')).rejects.toThrow(
      'You have already rated this order for this type'
    );

    const replay = {
      recipientUserId: 'user-client',
      ratingId: 'rating-1',
      orderId: 'order-1',
      orderNumber: '30141783',
      preferredLanguage: 'en',
    };
    await Promise.all([
      t.notifications.sendAgentRatedClientNotification(replay),
      t.notifications.sendAgentRatedClientNotification(replay),
    ]);
    expect(t.messages.size).toBe(1);
    expect(t.notifications.sendPushNotificationByUserId).toHaveBeenCalledTimes(
      1
    );
  });

  it('notifies the client even when the same account is the delivery agent', async () => {
    const t = setup({ language: 'fr' });
    t.env.profile = { ...t.agent, client: { id: 'client-1' } };
    const original = t.hasura.executeQuery.getMockImplementation();
    if (!original) throw new Error('Missing mock');
    t.hasura.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('AgentRatedClientRecipient')) {
        return {
          clients_by_pk: {
            user_id: 'user-agent',
            user: { preferred_language: 'fr' },
          },
        };
      }
      return original(query);
    });
    await t.ratings.createRating(dto, 'user-agent');
    await flush();
    expect([...t.messages.values()]).toEqual([
      expect.objectContaining({
        user_id: 'user-agent',
        message_type: 'AGENT_RATED_CLIENT',
      }),
    ]);
    expect(t.notifications.sendPushNotificationByUserId).toHaveBeenCalledTimes(1);
    expect(t.notifications.sendPushNotificationByUserId.mock.calls[0][0]).toBe(
      'user-agent'
    );
  });

  it('keeps the in-app notice when push is disabled', async () => {
    const t = setup({ pushEnabled: false });
    await t.ratings.createRating(dto, 'user-agent');
    await flush();
    expect(t.messages.size).toBe(1);
    expect(t.notifications.sendPushNotificationByUserId).not.toHaveBeenCalled();
  });

  it('sends no push if the in-app notice cannot be recorded, and keeps the rating', async () => {
    const t = setup();
    const original = t.hasura.executeMutation.getMockImplementation()!;
    t.hasura.executeMutation.mockImplementation(async (mutation, vars) => {
      if (mutation.includes('InsertAgentRatedClientNotice'))
        throw new Error('database unavailable');
      return original(mutation, vars);
    });
    await expect(t.ratings.createRating(dto, 'user-agent')).resolves.toEqual(
      expect.objectContaining({ id: 'rating-1' })
    );
    await flush();
    expect(t.notifications.sendPushNotificationByUserId).not.toHaveBeenCalled();
  });

  it('does not notify a client who is not part of the order', async () => {
    const t = setup();
    await t.ratings.createRating(
      { ...dto, ratedEntityId: 'another-client' },
      'user-agent'
    );
    await flush();
    expect(t.messages.size).toBe(0);
    expect(t.notifications.sendPushNotificationByUserId).not.toHaveBeenCalled();
  });

  it.each([
    [
      RatingType.CLIENT_TO_AGENT,
      RatedEntityType.AGENT,
      'agent-1',
      'user-agent',
    ],
    [
      RatingType.CLIENT_TO_ITEM,
      RatedEntityType.ITEM,
      'item-1',
      'user-business',
    ],
  ])(
    'preserves the existing push for %s',
    async (ratingType, entityType, entityId, recipient) => {
      const t = setup();
      t.env.profile = t.client;
      await t.ratings.createRating(
        {
          ...dto,
          ratingType,
          ratedEntityType: entityType as RatedEntityType,
          ratedEntityId: entityId,
        },
        'user-client'
      );
      await flush();
      expect(t.messages.size).toBe(0);
      expect(
        t.notifications.sendPushNotificationByUserId
      ).toHaveBeenCalledTimes(1);
      expect(
        t.notifications.sendPushNotificationByUserId.mock.calls[0][0]
      ).toBe(recipient);
      expect(
        t.notifications.sendPushNotificationByUserId.mock.calls[0][3]
      ).toEqual(expect.objectContaining({ type: 'rating_received' }));
    }
  );
});
