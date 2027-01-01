import { readFileSync } from 'fs';
import { join } from 'path';
import { load } from 'js-yaml';
import { parse } from 'graphql';
import { OrdersService } from './orders.service';
import {
  AGENT_CONTACT_STATUSES,
  withPrivateAssignedAgent,
} from './agent-contact-privacy.util';

const client = {
  id: 'client-user',
  active_persona: 'client',
  client: { id: 'client-1' },
};
const business = {
  id: 'business-user',
  active_persona: 'business',
  business: { id: 'business-1' },
};

function makeOrder(over: Record<string, any> = {}): any {
  return {
    id: 'order-1',
    order_number: '12345678',
    client_id: 'client-1',
    business_id: 'business-1',
    business_location_id: 'location-1',
    fulfillment_method: 'delivery',
    current_status: 'assigned_to_agent',
    currency: 'XAF',
    assigned_agent_id: 'agent-1',
    subtotal: 5000,
    total_amount: 5500,
    order_items: [],
    client: {
      id: 'client-1',
      user_id: 'client-user',
      user: { id: 'client-user' },
    },
    business: { id: 'business-1', user_id: 'business-user' },
    assigned_agent: {
      id: 'agent-1',
      user_id: 'agent-user-1',
      is_verified: true,
      is_internal: true,
      user: {
        id: 'agent-user-1',
        first_name: 'Amina',
        last_name: 'Ngo',
        email: 'amina-private@example.com',
        phone_number: '+237 670 00 00 01',
        profile_picture_url: 'https://example.com/amina.jpg',
      },
    },
    order_status_history: [
      {
        id: 'h0',
        status: 'assigned_to_agent',
        changed_by_type: 'agent',
        changed_by_user_id: 'previous-agent-user',
        notes: 'Previous assignment',
        changed_by_user: {
          id: 'previous-agent-user',
          first_name: 'PreviousCourier',
          last_name: 'Old',
          email: 'previous@example.com',
          agent: {
            id: 'agent-0',
            user: {
              first_name: 'PreviousCourier',
              last_name: 'Old',
              email: 'previous@example.com',
            },
          },
        },
      },
      {
        id: 'h1',
        status: 'assigned_to_agent',
        changed_by_type: 'agent',
        changed_by_user_id: 'agent-user-1',
        notes: null,
        changed_by_user: {
          id: 'agent-user-1',
          first_name: 'Amina',
          last_name: 'Ngo',
          email: 'amina-private@example.com',
          agent: {
            id: 'agent-1',
            user: {
              first_name: 'Amina',
              last_name: 'Ngo',
              email: 'amina-private@example.com',
            },
          },
        },
      },
    ],
    ...over,
  };
}

describe('assigned agent privacy', () => {
  let svc: any;
  let user: any;
  let order: any;
  let queries: Array<{ query: string; vars: any }>;

  beforeEach(() => {
    svc = Object.create(OrdersService.prototype);
    user = client;
    order = makeOrder();
    queries = [];
    svc.logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() };
    svc.hasuraUserService = {
      getUser: jest.fn(async () => user),
      sessionPersonaContext: jest.fn(() => ({
        activePersona: user.active_persona,
        jwtDefaultRole: user.active_persona,
        jwtAllowedRoles: [user.active_persona],
      })),
    };
    svc.getOrderDetails = jest.fn(async () => order);
    svc.getOrderDetailsByNumber = jest.fn(async () => order);
    svc.getAgentInfo = jest.fn(async () => ({
      isAgent: false,
      isVerified: false,
    }));
    svc.canAccessOrder = jest.fn(async () => false);
    svc.requireBusinessOrderAccess = jest.fn(async () => 'delegate');
    svc.withBuyerReliability = jest.fn(async (rows: any[]) => rows);
    svc.withBusinessItemsAmounts = jest.fn(async (rows: any[]) => rows);
    svc.mobilePaymentsDatabaseService = {
      getPendingClaimTransaction: jest.fn(),
      getPendingClaimTransactionForOrders: jest.fn(),
      getPendingClaimTransactionsForOrderNumbers: jest.fn(async () => []),
    };
    svc.hasuraSystemService = {
      executeQuery: jest.fn(async (query: any, vars: any) => {
        const q = String(query?.loc?.source?.body ?? query);
        queries.push({ query: q, vars });
        if (q.includes('query GetOrderById')) {
          return {
            orders_by_pk: order,
            rating_aggregates: [{ average_rating: '4.75', total_ratings: 8 }],
          };
        }
        if (q.includes('query GetAssignedAgentRating')) {
          return {
            rating_aggregates: [{ average_rating: 3, total_ratings: 2 }],
          };
        }
        return { orders: [order], buyers: [], order_holds: [] };
      }),
    };
  });

  const users: Array<[string, any]> = [
    ['client', client],
    ['business', business],
  ];

  describe.each(users)('%s', (name, viewer) => {
    beforeEach(() => {
      user = viewer;
    });

    it.each(AGENT_CONTACT_STATUSES.map((s) => [s]))(
      'returns a minimal card while the order is %s',
      async (status) => {
        order = makeOrder({ current_status: status });
        const res: any = await svc.getOrderById('order-1');
        expect(res.agent_card).toEqual({
          agent_id: 'agent-1',
          display_name: 'Amina Ngo',
          profile_picture_url: 'https://example.com/amina.jpg',
          is_verified: true,
          rating: { average: 4.8, count: 8 },
          phone_number: '+237670000001',
        });
        expect(queries).toHaveLength(1);
        expect(queries[0].vars).toEqual({
          orderId: 'order-1',
          agentRatingId: 'agent-1',
        });
        const json = JSON.stringify(res);
        expect(json).not.toContain('amina-private@example.com');
        expect(json).not.toContain('PreviousCourier');
        expect(json).not.toContain('previous@example.com');
        expect(res.assigned_agent).not.toHaveProperty('is_internal');
      }
    );

    it.each([
      'pending_payment',
      'pending',
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'awaiting_client_confirmation',
      'pending_auto_complete',
      'delivered',
      'complete',
      'cancelled',
      'failed',
      'refunded',
      'disputed',
    ])('removes agent details when the order is %s', async (status) => {
      order = makeOrder({ current_status: status });
      for (const res of [
        await svc.getOrderById('order-1'),
        await svc.getOrderByNumber('12345678'),
      ]) {
        expect((res as any).agent_card).toBeUndefined();
        const json = JSON.stringify(res);
        expect(json).not.toContain('Amina');
        expect(json).not.toContain('Ngo');
        expect(json).not.toContain('670');
        expect(json).not.toContain('amina.jpg');
        expect(json).not.toContain('amina-private@example.com');
      }
    });

    it('denies another ' + name + ' who does not own the order', async () => {
      user =
        name === 'client'
          ? { ...client, id: 'someone-else', client: { id: 'client-2' } }
          : { ...business, id: 'someone-else', business: { id: 'business-2' } };
      await expect(svc.getOrderById('order-1')).rejects.toThrow();
      const byNumber = await svc.getOrderByNumber('12345678');
      expect(JSON.stringify(byNumber)).not.toContain('Amina');
    });

    it('removes agent details from the order list after completion', async () => {
      order = makeOrder({ current_status: 'complete' });
      const res: any = await svc.getOrders(undefined, 10);
      expect(JSON.stringify(res)).not.toContain('Amina');
      expect(JSON.stringify(res)).not.toContain('amina.jpg');
      order = makeOrder();
      const active: any = await svc.getOrders(undefined, 10);
      expect(active[0].assigned_agent.user.first_name).toBe('Amina');
      expect(JSON.stringify(active)).not.toContain('amina-private@example.com');
    });
  });

  it('gives an authorized business delegate the same card', async () => {
    const res: any = await svc.getOrderById('order-1', {
      userId: 'delegate',
      businessId: 'business-1',
      locationId: 'location-1',
    });
    expect(res.agent_card.agent_id).toBe('agent-1');
    expect(svc.requireBusinessOrderAccess).toHaveBeenCalled();
  });

  it('returns only the new agent after reassignment, even between reads', async () => {
    const before = makeOrder();
    order = makeOrder({
      assigned_agent_id: 'agent-2',
      order_status_history: [],
      assigned_agent: {
        id: 'agent-2',
        user_id: 'agent-user-2',
        is_verified: false,
        user: {
          id: 'agent-user-2',
          first_name: 'Paul',
          last_name: 'Mbarga',
          email: 'paul@example.com',
          phone_number: null,
          profile_picture_url: null,
        },
      },
    });
    svc.getOrderDetails.mockResolvedValue(before);
    const res: any = await svc.getOrderById('order-1');
    expect(res.agent_card).toEqual({
      agent_id: 'agent-2',
      display_name: 'Paul Mbarga',
      profile_picture_url: null,
      is_verified: false,
      rating: { average: 3, count: 2 },
      phone_number: null,
    });
    expect(JSON.stringify(res)).not.toContain('Amina');

    order = makeOrder({
      current_status: 'ready_for_pickup',
      assigned_agent_id: null,
      assigned_agent: null,
      order_status_history: [],
    });
    svc.getOrderDetails.mockResolvedValue(order);
    expect(
      ((await svc.getOrderById('order-1')) as any).agent_card
    ).toBeUndefined();
  });

  it('does not mutate the stored order and rejects non-owners', () => {
    const original = makeOrder();
    const copy = JSON.parse(JSON.stringify(original));
    const res: any = withPrivateAssignedAgent(
      original,
      { persona: 'business', businessId: 'other' },
      { includeCard: true }
    );
    expect(res.agent_card).toBeUndefined();
    expect(JSON.stringify(res)).not.toContain('Amina');
    expect(original).toEqual(copy);
  });

  it('builds a valid combined GraphQL query', async () => {
    await svc.getOrderById('order-1');
    const doc = parse(queries[0].query);
    expect(doc.definitions[0]).toMatchObject({ kind: 'OperationDefinition' });
    expect(queries[0].query).toContain('rating_aggregates');
  });

  it.each(['agents', 'users'])(
    'Hasura %s permissions only let each role read its own rows',
    (table) => {
      const meta: any = load(
        readFileSync(
          join(
            __dirname,
            '../../../hasura/metadata/databases/Rendasua/tables/public_' +
              table +
              '.yaml'
          ),
          'utf8'
        )
      );
      expect(meta.select_permissions.length).toBeGreaterThan(0);
      for (const p of meta.select_permissions) {
        expect(['agent', 'business', 'client', 'partner', 'user']).toContain(
          p.role
        );
        const expected =
          table === 'users'
            ? {
                _and: [
                  { id: { _eq: 'X-Hasura-User-Id' } },
                  { account_status: { _eq: 'active' } },
                ],
              }
            : { user: { id: { _eq: 'X-Hasura-User-Id' } } };
        expect(p.permission.filter).toEqual(expected);
      }
    }
  );
});
