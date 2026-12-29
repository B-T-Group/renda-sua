import { AssistantBusinessToolsService } from '../assistant/assistant-business-tools.service';
import { emptyRequestContext, REQUEST_CONTEXT_CLS_KEY } from '../auth/request-context';
import { setupRequestContextCls } from '../auth/request-context-cls.setup';
import { DelegationAccessService } from '../delegations/delegation-access.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { InventoryItemsController } from '../inventory-items/inventory-items.controller';
import { BusinessAvailabilityController } from '../orders/business-availability.controller';
import { OrdersController } from '../orders/orders.controller';
import { WhatsAppOrderActionService } from '../orders/whatsapp-order-action.service';
import { RestaurantsController } from '../restaurants/restaurants.controller';
import {
  MerchantActivity,
  isPresenceSkippedPath,
  recordMerchantActivity,
  setMerchantActivitySink,
} from './merchant-activity';

const USER = '11111111-1111-4111-8111-111111111111';
const BIZ = '22222222-2222-4222-8222-222222222222';
const LOC = '33333333-3333-4333-8333-333333333333';

describe('merchant activity hooks', () => {
  let seen: MerchantActivity[];
  beforeEach(() => {
    seen = [];
    setMerchantActivitySink((a) => seen.push(a));
  });
  afterEach(() => setMerchantActivitySink(null));

  it('never throws from the hook', () => {
    setMerchantActivitySink(() => {
      throw new Error('boom');
    });
    expect(() => recordMerchantActivity({ businessId: BIZ })).not.toThrow();
  });

  describe('HasuraUserService.getUser', () => {
    function setup(url: string, persona: 'business' | 'client' = 'business', extra = {}) {
      const store = new Map<string, unknown>();
      const cls = { get: (k: string) => store.get(k), set: (k: string, v: unknown) => store.set(k, v) };
      setupRequestContextCls(cls as any, { headers: {}, originalUrl: url });
      const ctx = {
        ...(store.get(REQUEST_CONTEXT_CLS_KEY) as object),
        userId: USER,
        authToken: 't',
        jwtDefaultRole: persona,
        jwtAllowedRoles: ['business', 'client'],
        activePersona: persona,
        ...extra,
      };
      store.set(REQUEST_CONTEXT_CLS_KEY, ctx);
      const system = {
        getUserByIdWithRelations: jest.fn().mockResolvedValue({
          id: USER,
          client: { id: 'c1' },
          agent: null,
          business: { id: BIZ },
        }),
        getAllUserAddresses: jest.fn().mockResolvedValue([]),
      };
      return new HasuraUserService({ get: () => ({}) } as any, system as any, cls as any);
    }

    it('records the caller’s own business', async () => {
      await setup('/api/dashboard/business').getUser();
      expect(seen).toEqual([{ businessId: BIZ }]);
    });

    it.each([
      '/api/locations/agent/me',
      '/api/locations/agent/me/?x=1',
      '/api/messages/unread-count',
      '/api/notifications/push-token',
      '/api/auth/login/refresh',
      '/api/admin/items/123',
      '/api/content-reports/admin/queue',
    ])('ignores %s', async (url) => {
      await setup(url).getUser();
      expect(seen).toEqual([]);
    });

    it('honours the skip marker with an explicit context', async () => {
      await setup('/api/locations/agent/me').getUser(
        emptyRequestContext({ userId: USER, authToken: 't', jwtDefaultRole: 'business' })
      );
      expect(seen).toEqual([]);
    });

    it('ignores client mode and delegated sessions', async () => {
      await setup('/api/orders', 'client').getUser();
      await setup('/api/orders', 'business', { activeDelegation: 'd1' }).getUser();
      expect(seen).toEqual([]);
    });

    it('does not skip ordinary paths', () => {
      expect(isPresenceSkippedPath('/api/messages')).toBe(false);
      expect(isPresenceSkippedPath('/api/locations/supported')).toBe(false);
      expect(isPresenceSkippedPath(undefined)).toBe(false);
    });
  });

  it('records delegate activity for that location only', async () => {
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({
        location_delegations_by_pk: {
          id: 'd1',
          user_id: USER,
          business_location_id: LOC,
          status: 'active',
          business_location: { id: LOC, business_id: BIZ, business: { id: BIZ } },
        },
      }),
    };
    const access = new DelegationAccessService(hasura as any);
    await access.resolve(USER, 'd1');
    await expect(access.resolve('someone-else', 'd1')).rejects.toBeDefined();
    expect(seen).toEqual([{ businessId: BIZ, locationId: LOC }]);
  });

  it('records WhatsApp actions by actor kind', async () => {
    const wa: any = new WhatsAppOrderActionService({} as any, {} as any, {} as any, {} as any);
    const order = { id: 'o1', order_number: '1', business_id: BIZ, business_location_id: LOC };
    await wa.runAction('NOT_READY', order, { kind: 'owner', userId: USER, businessId: BIZ }, 'en');
    await wa.runAction('NOT_READY', order, { kind: 'delegate', userId: USER, businessId: BIZ, locationIds: [LOC] }, 'en');
    await wa.runAction('NOT_READY', order, { kind: 'location_alert', ownerUserId: USER, businessId: BIZ, locationIds: [LOC] }, 'en');
    await wa.runAction('NOT_READY', order, { kind: 'delegate', userId: USER, businessId: BIZ, locationIds: ['other'] }, 'en');
    expect(seen).toEqual([
      { businessId: BIZ },
      { businessId: BIZ, locationId: LOC },
      { businessId: BIZ, locationId: LOC },
    ]);
  });

  it('records assistant business tools only', async () => {
    const tools = new AssistantBusinessToolsService({
      executeQuery: jest.fn().mockResolvedValue({}),
    } as any);
    const id: any = { isVerified: true, accountType: 'business', businessId: BIZ };
    await tools.run('unknown', id);
    await tools.run('get_my_business_orders', { ...id, accountType: 'client' });
    expect(seen).toEqual([]);
    await tools.run('get_my_business_orders', id).catch(() => undefined);
    expect(seen).toEqual([{ businessId: BIZ }]);
  });
});

describe('presence in API responses', () => {
  const fields = {
    presence: { state: 'online', last_active: { unit: 'now', value: null } },
    may_delay_confirmation: false,
  };
  let presence: any;
  beforeEach(() => {
    presence = {
      forStore: jest.fn().mockResolvedValue(fields),
      forItem: jest.fn().mockResolvedValue(fields.presence),
      withCheckoutDelayNotes: jest.fn(async (r) => r),
      isVisible: jest.fn().mockResolvedValue(true),
      setVisible: jest.fn(async (_b, v) => v),
    };
  });

  const inventory = (svc: any) =>
    new InventoryItemsController(svc, {} as any, {} as any, {} as any, undefined, presence);

  it('adds presence to a paused, closed store without touching availability', async () => {
    const store = {
      business_id: BIZ,
      business_location_id: LOC,
      timezone: 'Africa/Douala',
      orders_paused: true,
      is_open_now: false,
      can_accept_orders: false,
    };
    const res = await inventory({ getInventoryStoreById: async () => store }).getInventoryStoreById(LOC);
    expect(res.data.store).toEqual({ ...store, ...fields });
    expect(presence.forStore).toHaveBeenCalledWith({ businessId: BIZ, locationId: LOC, timezone: 'Africa/Douala' });
  });

  it('adds presence to item detail', async () => {
    const item = { id: 'i1', business_location_id: LOC, business_location: { business_id: BIZ } };
    const res = await inventory({ getInventoryItemById: async () => item }).getInventoryItemById('i1');
    expect(res.data).toEqual({ ...item, presence: fields.presence });
  });

  it('adds presence to the restaurant menu but not the list', async () => {
    const restaurant = { business_id: BIZ, business_location_id: LOC, timezone: 'UTC', is_open_now: false };
    const c = new RestaurantsController(
      {
        getMenu: async () => ({ restaurant, sections: [] }),
        listRestaurants: async () => ({ restaurants: [restaurant] }),
      } as any,
      presence
    );
    expect((await c.menu(LOC)).data.restaurant).toEqual({ ...restaurant, ...fields });
    expect(JSON.stringify(await c.list())).not.toContain('presence');
  });

  it('decorates checkout preflight', async () => {
    const c: any = Object.create(OrdersController.prototype);
    c.hasuraUserService = { isConfigured: () => false };
    c.checkoutPreflightService = { resolve: async () => ({ groups: [] }) };
    c.presence = presence;
    await c.resolveCheckoutPreflight(emptyRequestContext(), {}, { headers: {} });
    expect(presence.withCheckoutDelayNotes).toHaveBeenCalledWith({ groups: [] });
  });

  describe('visibility setting', () => {
    const controller = (persona = 'business', ctx = {}) =>
      new BusinessAvailabilityController(
        { getReliability: async () => ({ accepting_orders: true }) } as any,
        {
          getUser: async () => ({ id: USER, active_persona: persona, business: { id: BIZ } }),
          resolveContext: () => ctx,
        } as any,
        { require: async () => ({}), assertBusiness: async () => undefined } as any,
        presence
      );

    it('is read with reliability by the owner only', async () => {
      expect(await controller().getMyReliability()).toEqual({ accepting_orders: true, presence_visible: true });
      expect(await controller().getAdminReliability(BIZ)).toEqual({ accepting_orders: true });
      presence.isVisible.mockResolvedValueOnce(null);
      expect(await controller().getMyReliability()).toEqual({ accepting_orders: true });
    });

    it('lets the owner change it', async () => {
      expect(await controller().updatePresence({ visible: false })).toEqual({ success: true, presence_visible: false });
      expect(presence.setVisible).toHaveBeenCalledWith(BIZ, false);
    });

    it('rejects non-owners and bad input', async () => {
      await expect(controller('client').updatePresence({ visible: false })).rejects.toMatchObject({ status: 403 });
      await expect(controller('business', { activeDelegation: 'd' }).updatePresence({ visible: false })).rejects.toMatchObject({ status: 403 });
      await expect(controller().updatePresence({ visible: 'no' as any })).rejects.toMatchObject({ status: 400 });
      expect(presence.setVisible).not.toHaveBeenCalled();
    });
  });
});
