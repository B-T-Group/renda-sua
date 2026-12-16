import { BadRequestException } from '@nestjs/common';
import { RatingsService } from './ratings.service';
import { RatingType } from './dto/create-rating.dto';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('RatingsService', () => {
  const orderBase = {
    id: 'order-1',
    order_number: 'ORD-1',
    client_id: 'client-1',
    business_id: 'business-1',
    assigned_agent_id: 'agent-1',
    current_status: 'complete',
    created_at: '2026-07-01T00:00:00.000Z',
    completed_at: new Date(Date.now() - 8 * DAY_MS).toISOString(),
    order_items: [
      { item_id: 'item-1', item_name: 'Item One' },
      { item_id: 'item-2', item_name: 'Item Two' },
    ],
  };

  const clientProfile = {
    id: 'user-client',
    first_name: 'Cli',
    last_name: 'Ent',
    client: { id: 'client-1' },
  };

  const agentProfile = {
    id: 'user-agent',
    first_name: 'Age',
    last_name: 'Nt',
    agent: { id: 'agent-1' },
  };

  function buildService(overrides: {
    order?: any;
    profile?: any;
    ratings?: any[];
  }) {
    const executeQuery = jest.fn(async (query: string) => {
      if (query.includes('GetOrder(')) {
        return { orders_by_pk: overrides.order ?? orderBase };
      }
      if (query.includes('GetUserProfile')) {
        return { users_by_pk: overrides.profile ?? clientProfile };
      }
      if (query.includes('GetRatingsForOrder')) {
        return { ratings: overrides.ratings ?? [] };
      }
      if (query.includes('GetExistingRating')) {
        return { ratings: [] };
      }
      if (query.includes('Validate')) {
        return { items_by_pk: { id: 'item-1' } };
      }
      return {};
    });
    const hasura = {
      executeQuery,
      executeMutation: jest.fn(async () => ({
        insert_ratings_one: { id: 'rating-1' },
      })),
    } as any;
    const notifications = { sendRatingReceivedPush: jest.fn() } as any;
    const config = {
      get: jest.fn(() => ({ itemRatingDelayDays: 7 })),
    } as any;
    return new RatingsService(hasura, notifications, config);
  }

  describe('getOrderRatingEligibility', () => {
    it('lets the client rate agent and items once the delay elapsed', async () => {
      const service = buildService({});

      const eligibility = await service.getOrderRatingEligibility(
        'order-1',
        'user-client'
      );

      expect(eligibility.canRateAgent).toBe(true);
      expect(eligibility.canRateItem).toBe(true);
      expect(eligibility.canRateClient).toBe(false);
      expect(eligibility.agentId).toBe('agent-1');
      expect(eligibility.items).toEqual([
        { id: 'item-1', name: 'Item One', rated: false },
        { id: 'item-2', name: 'Item Two', rated: false },
      ]);
    });

    it('locks item rating before the delay and reports the unlock time', async () => {
      const completedAt = new Date(Date.now() - 1 * DAY_MS).toISOString();
      const service = buildService({
        order: { ...orderBase, completed_at: completedAt },
      });

      const eligibility = await service.getOrderRatingEligibility(
        'order-1',
        'user-client'
      );

      expect(eligibility.canRateItem).toBe(false);
      expect(eligibility.canRateAgent).toBe(true);
      expect(eligibility.itemRatingUnlocksAt).toBe(
        new Date(new Date(completedAt).getTime() + 7 * DAY_MS).toISOString()
      );
    });

    it('hides CTAs the client already used and tracks per-item state', async () => {
      const service = buildService({
        ratings: [
          {
            rating_type: 'client_to_agent',
            rater_user_id: 'user-client',
            rated_entity_id: 'agent-1',
          },
          {
            rating_type: 'client_to_item',
            rater_user_id: 'user-client',
            rated_entity_id: 'item-1',
          },
        ],
      });

      const eligibility = await service.getOrderRatingEligibility(
        'order-1',
        'user-client'
      );

      expect(eligibility.canRateAgent).toBe(false);
      // item-2 is still unrated
      expect(eligibility.canRateItem).toBe(true);
      expect(eligibility.items).toEqual([
        { id: 'item-1', name: 'Item One', rated: true },
        { id: 'item-2', name: 'Item Two', rated: false },
      ]);
    });

    it('exposes the assigned agent name and photo to the client only', async () => {
      const order = {
        ...orderBase,
        assigned_agent: {
          user: {
            first_name: 'Age',
            last_name: 'Nt',
            profile_picture_url: 'https://cdn.example/a.jpg',
          },
        },
      };

      const asClient = await buildService({ order }).getOrderRatingEligibility(
        'order-1',
        'user-client'
      );
      const asAgent = await buildService({
        order,
        profile: agentProfile,
      }).getOrderRatingEligibility('order-1', 'user-agent');

      expect(asClient.agent).toEqual({
        firstName: 'Age',
        lastName: 'Nt',
        profilePictureUrl: 'https://cdn.example/a.jpg',
      });
      expect(asAgent.agent).toBeNull();
    });

    it('returns a null agent profile when no agent user is loaded', async () => {
      const eligibility = await buildService({}).getOrderRatingEligibility(
        'order-1',
        'user-client'
      );

      expect(eligibility.agent).toBeNull();
    });

    it('only offers rate-client to the assigned agent on complete orders', async () => {
      const service = buildService({ profile: agentProfile });

      const eligibility = await service.getOrderRatingEligibility(
        'order-1',
        'user-agent'
      );

      expect(eligibility.canRateClient).toBe(true);
      expect(eligibility.canRateAgent).toBe(false);
      expect(eligibility.canRateItem).toBe(false);
    });

    it('offers nothing while the order is not complete', async () => {
      const service = buildService({
        order: {
          ...orderBase,
          current_status: 'out_for_delivery',
          completed_at: null,
        },
      });

      const eligibility = await service.getOrderRatingEligibility(
        'order-1',
        'user-client'
      );

      expect(eligibility.canRateAgent).toBe(false);
      expect(eligibility.canRateItem).toBe(false);
      expect(eligibility.itemRatingUnlocksAt).toBeNull();
    });
  });

  describe('createRating client_to_item delay gate', () => {
    const itemRatingDto = {
      orderId: 'order-1',
      ratingType: RatingType.CLIENT_TO_ITEM,
      ratedEntityType: 'item' as any,
      ratedEntityId: 'item-1',
      rating: 5,
    } as any;

    it('rejects item ratings before the delay elapsed', async () => {
      const service = buildService({
        order: {
          ...orderBase,
          completed_at: new Date(Date.now() - 2 * DAY_MS).toISOString(),
        },
      });

      await expect(
        service.createRating(itemRatingDto, 'user-client')
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects item ratings for items outside the order', async () => {
      const service = buildService({});

      await expect(
        service.createRating(
          { ...itemRatingDto, ratedEntityId: 'other-item' },
          'user-client'
        )
      ).rejects.toThrow('Item is not part of this order');
    });

    it('accepts item ratings after the delay elapsed', async () => {
      const service = buildService({});

      const rating = await service.createRating(itemRatingDto, 'user-client');

      expect(rating).toEqual({ id: 'rating-1' });
    });
  });

  describe('getReceivedRatings', () => {
    it('maps order_number for agent persona ratings', async () => {
      const executeQuery = jest.fn(async (query: string) => {
        if (query.includes('GetUserProfile')) {
          return { users_by_pk: agentProfile };
        }
        if (query.includes('GetReceivedRatings')) {
          return {
            ratings: [
              {
                id: 'r1',
                rating: 5,
                comment: 'Great',
                rating_type: 'client_to_agent',
                rated_entity_type: 'agent',
                rated_entity_id: 'agent-1',
                order_id: 'order-1',
                rental_booking_id: null,
                created_at: '2026-12-01T00:00:00.000Z',
                order_details: { order_number: 'ORD-1' },
              },
            ],
          };
        }
        return {};
      });
      const service = new RatingsService(
        { executeQuery } as any,
        { sendRatingReceivedPush: jest.fn() } as any,
        { get: jest.fn(() => ({ itemRatingDelayDays: 7 })) } as any
      );

      const rows = await service.getReceivedRatings('user-agent', 'agent');

      expect(rows).toEqual([
        expect.objectContaining({
          id: 'r1',
          comment: 'Great',
          order_id: 'order-1',
          order_number: 'ORD-1',
        }),
      ]);
    });

    it('returns nothing when the user or that persona is missing', async () => {
      const executeQuery = jest.fn(async () => ({ users_by_pk: null }));
      const service = new RatingsService(
        { executeQuery } as any,
        { sendRatingReceivedPush: jest.fn() } as any,
        { get: jest.fn(() => ({ itemRatingDelayDays: 7 })) } as any
      );

      await expect(service.getReceivedRatings('missing', 'agent')).resolves.toEqual(
        []
      );
      expect(executeQuery).toHaveBeenCalledTimes(1);

      executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetUserProfile')) return { users_by_pk: agentProfile };
        return { ratings: [{ id: 'leak' }] };
      });
      await expect(
        service.getReceivedRatings('user-agent', 'client')
      ).resolves.toEqual([]);
      const queriedRatings = executeQuery.mock.calls.some((call) =>
        String(call[0]).includes('GetReceivedRatings')
      );
      expect(queriedRatings).toBe(false);
    });

    it('loads business item and rental ratings without an entity type', async () => {
      const executeQuery = jest.fn(async (query: string) => {
        if (query.includes('GetUserProfile')) {
          return { users_by_pk: { ...agentProfile, business: { id: 'biz-9' } } };
        }
        return {
          ratings: [
            {
              id: 'r2',
              rating: 4,
              comment: null,
              rating_type: 'client_to_item',
              rated_entity_type: 'item',
              rated_entity_id: 'item-1',
              order_id: null,
              rental_booking_id: 'book-1',
              created_at: '2026-12-02T00:00:00.000Z',
              order_details: null,
            },
          ],
        };
      });
      const service = new RatingsService(
        { executeQuery } as any,
        { sendRatingReceivedPush: jest.fn() } as any,
        { get: jest.fn(() => ({ itemRatingDelayDays: 7 })) } as any
      );

      const rows = await service.getReceivedRatings('user-biz', 'business');
      const ratingsCall = executeQuery.mock.calls.find((call) =>
        String(call[0]).includes('GetBusinessReceivedRatings')
      );

      expect(String(ratingsCall?.[0])).toContain('rated_entity_type: {_eq: "item"}');
      expect(String(ratingsCall?.[0])).toContain(
        'rental_booking: { business_id: {_eq: $entityId} }'
      );
      expect(ratingsCall?.[1]).toEqual({
        entityId: 'biz-9',
        limit: 20,
        offset: 0,
      });
      expect(rows).toEqual([
        expect.objectContaining({
          id: 'r2',
          rental_booking_id: 'book-1',
          order_number: null,
          comment: null,
        }),
      ]);
    });

    it('scopes a client to that client and swallows a query failure', async () => {
      const executeQuery = jest.fn(async (query: string) => {
        if (query.includes('GetUserProfile')) {
          return { users_by_pk: clientProfile };
        }
        return { ratings: [] };
      });
      const service = new RatingsService(
        { executeQuery } as any,
        { sendRatingReceivedPush: jest.fn() } as any,
        { get: jest.fn(() => ({ itemRatingDelayDays: 7 })) } as any
      );

      await service.getReceivedRatings('user-client', 'client');
      const ratingsCall = executeQuery.mock.calls.find((call) =>
        String(call[0]).includes('GetReceivedRatings')
      );
      expect(String(ratingsCall?.[0])).not.toContain('business_id');
      expect(ratingsCall?.[1]).toEqual({
        entityId: 'client-1',
        entityType: 'client',
        limit: 20,
        offset: 0,
      });

      executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetUserProfile')) return { users_by_pk: clientProfile };
        throw new Error('hasura down');
      });
      await expect(
        service.getReceivedRatings('user-client', 'client')
      ).resolves.toEqual([]);
    });
  });
});
