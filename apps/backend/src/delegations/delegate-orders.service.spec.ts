jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { HttpStatus } from '@nestjs/common';
import { DelegateOrdersService } from './delegate-orders.service';
import type { DelegationAccessContext } from './delegation.types';

describe('DelegateOrdersService location scope', () => {
  const ctx: DelegationAccessContext = {
    userId: 'user-1',
    delegationId: 'grant-1',
    businessId: 'biz-1',
    locationId: 'loc-1',
    role: { id: 'role-om', key: 'order_manager', name: 'Order Manager' },
    permissions: ['delegation.orders.read', 'delegation.orders.manage'],
  };

  let hasura: { executeQuery: jest.Mock };
  let orders: { getOrderById: jest.Mock; withBusinessItemsAmounts: jest.Mock };
  let acceptance: {
    markBusy: jest.Mock;
    getPendingAcceptanceForLocation: jest.Mock;
  };
  let service: DelegateOrdersService;

  beforeEach(() => {
    hasura = { executeQuery: jest.fn() };
    orders = {
      getOrderById: jest.fn(),
      withBusinessItemsAmounts: jest.fn(async (list: unknown[]) => list),
    };
    acceptance = {
      markBusy: jest.fn().mockResolvedValue({ success: true }),
      getPendingAcceptanceForLocation: jest.fn().mockResolvedValue({
        active: true,
      }),
    };
    service = new DelegateOrdersService(
      hasura as any,
      orders as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      acceptance as any,
      {} as any,
      {} as any
    );
  });

  it('blocks orders from another location', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders_by_pk: {
        id: 'ord-2',
        business_id: 'biz-1',
        business_location_id: 'loc-other',
      },
    });
    await expect(service.getById(ctx, 'ord-2')).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
    expect(orders.getOrderById).not.toHaveBeenCalled();
  });

  it('loads an order in the active location', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders_by_pk: {
        id: 'ord-1',
        business_id: 'biz-1',
        business_location_id: 'loc-1',
      },
    });
    orders.getOrderById.mockResolvedValue({ id: 'ord-1' });
    await expect(service.getById(ctx, 'ord-1')).resolves.toEqual({ id: 'ord-1' });
    expect(orders.getOrderById).toHaveBeenCalledWith('ord-1', {
      userId: 'user-1',
      businessId: 'biz-1',
      locationId: 'loc-1',
    });
  });

  it('lists orders with item images and store address for list confirm', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        business_locations_by_pk: { id: 'loc-1', business_id: 'biz-1' },
      })
      .mockResolvedValueOnce({ orders: [] });

    await expect(service.list(ctx)).resolves.toEqual([]);

    const listQuery = String(hasura.executeQuery.mock.calls[1][0]);
    expect(listQuery).toContain('item_images');
    expect(listQuery).toContain('display_url');
    expect(listQuery).toContain('variant_snapshot');
    expect(listQuery).toContain('business_location');
    expect(listQuery).toContain('delivery_time_windows');
    expect(listQuery).toMatch(/address\s*\{[\s\S]*\bstate\b[\s\S]*\bcountry\b/);
    expect(hasura.executeQuery.mock.calls[1][1]).toEqual({
      filters: { business_location_id: { _eq: 'loc-1' } },
    });
  });

  it('filters a location list by search in the database', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        business_locations_by_pk: { id: 'loc-1', business_id: 'biz-1' },
      })
      .mockResolvedValueOnce({ orders: [] });

    await service.list(ctx, { search: 'Ada' });

    expect(hasura.executeQuery.mock.calls[1][1]).toEqual({
      filters: {
        _and: [
          { business_location_id: { _eq: 'loc-1' } },
          {
            _or: [
              { order_number: { _ilike: '%Ada%' } },
              { client: { user: { first_name: { _ilike: '%Ada%' } } } },
              { client: { user: { last_name: { _ilike: '%Ada%' } } } },
            ],
          },
        ],
      },
    });
  });

  it('adds the business items amount to the location list, after the status filter', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        business_locations_by_pk: { id: 'loc-1', business_id: 'biz-1' },
      })
      .mockResolvedValueOnce({
        orders: [
          { id: 'a', current_status: 'pending' },
          { id: 'b', current_status: 'complete' },
        ],
      });
    orders.withBusinessItemsAmounts.mockImplementation(async (list: Array<{ id: string }>) =>
      list.map((o) => ({ ...o, business_items_amount: 34.5 }))
    );

    await expect(service.list(ctx, { current_status: 'pending' })).resolves.toEqual([
      { id: 'a', current_status: 'pending', business_items_amount: 34.5 },
    ]);
    expect(orders.withBusinessItemsAmounts).toHaveBeenCalledWith([
      { id: 'a', current_status: 'pending' },
    ]);
    const listQuery = String(hasura.executeQuery.mock.calls[1][0]);
    expect(listQuery).toContain('tax_breakdown');
    expect(listQuery).toContain('tax_jurisdiction');
  });

  it('marks Busy only after the order is in the active location', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders_by_pk: {
        id: 'ord-1',
        business_id: 'biz-1',
        business_location_id: 'loc-1',
      },
    });
    await service.markBusy(ctx, 'ord-1');
    expect(acceptance.markBusy).toHaveBeenCalledWith('ord-1', {
      userId: 'user-1',
      asDelegateLocationId: 'loc-1',
    });
  });

  it('does not mark Busy for an order at another location', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders_by_pk: {
        id: 'ord-2',
        business_id: 'biz-1',
        business_location_id: 'loc-other',
      },
    });
    await expect(service.markBusy(ctx, 'ord-2')).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
    expect(acceptance.markBusy).not.toHaveBeenCalled();
  });

  it('loads pending acceptance for the delegated location', async () => {
    hasura.executeQuery.mockResolvedValue({
      business_locations_by_pk: { id: 'loc-1', business_id: 'biz-1' },
    });
    await expect(service.pendingAcceptance(ctx)).resolves.toEqual({
      active: true,
    });
    expect(acceptance.getPendingAcceptanceForLocation).toHaveBeenCalledWith(
      'biz-1',
      'loc-1'
    );
  });

  describe('paging, status sets and summary', () => {
    const locationRow = {
      business_locations_by_pk: { id: 'loc-1', business_id: 'biz-1' },
    };

    it('filters a status set in the database and keeps the plain list path', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce(locationRow)
        .mockResolvedValueOnce({ orders: [{ id: 'a', current_status: 'pending' }] });

      const shown = await service.list(ctx, {
        current_status: { _nin: ['delivered'] },
      });

      expect(shown).toHaveLength(1);
      const [, vars] = hasura.executeQuery.mock.calls[1];
      expect(vars.filters).toEqual({
        _and: [
          { business_location_id: { _eq: 'loc-1' } },
          { current_status: { _nin: ['delivered'] } },
        ],
      });
      expect(vars.limit).toBeUndefined();
    });

    it('a plain list with no filters still queries the location only', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce(locationRow)
        .mockResolvedValueOnce({ orders: [] });
      await service.list(ctx);
      expect(hasura.executeQuery.mock.calls[1][1]).toEqual({
        filters: { business_location_id: { _eq: 'loc-1' } },
      });
    });

    it('listPage scopes to the location, applies the cursor and trims the extra row', async () => {
      hasura.executeQuery.mockResolvedValueOnce(locationRow).mockResolvedValueOnce({
        orders: [
          { id: 'o3', created_at: '2026-12-13T10:03:00+00:00' },
          { id: 'o2', created_at: '2026-12-13T10:02:00+00:00' },
          { id: 'o1', created_at: '2026-12-13T10:01:00+00:00' },
        ],
      });

      const page = await service.listPage(
        ctx,
        { current_status: { _in: ['delivered', 'complete'] } },
        { pageSize: 2, cursor: { createdAt: '2026-12-13T11:00:00+00:00', id: 'o9' } }
      );

      const [, vars] = hasura.executeQuery.mock.calls[1];
      expect(vars.limit).toBe(3);
      expect(vars.filters._and[0]).toEqual({
        business_location_id: { _eq: 'loc-1' },
      });
      expect(vars.filters._and[1]).toEqual({
        current_status: { _in: ['delivered', 'complete'] },
      });
      expect(vars.filters._and).toHaveLength(3);
      expect(page.orders.map((o: any) => o.id)).toEqual(['o3', 'o2']);
      expect(page.next_cursor).toEqual({
        created_at: '2026-12-13T10:02:00+00:00',
        id: 'o2',
      });
    });

    it('summary counts the delegate location only', async () => {
      hasura.executeQuery.mockResolvedValueOnce(locationRow);
      (orders as any).queryOrdersSummary = jest
        .fn()
        .mockResolvedValue({ active: 1, completed: 2, cancelled: 3, failed: 4 });

      const summary = await service.summary(ctx);

      expect(summary).toEqual({ active: 1, completed: 2, cancelled: 3, failed: 4 });
      expect((orders as any).queryOrdersSummary).toHaveBeenCalledWith({
        business_location_id: { _eq: 'loc-1' },
      });
    });
  });
});

describe('DelegateOrdersService status PATCH side effects', () => {
  const ctx: DelegationAccessContext = {
    userId: 'user-1',
    delegationId: 'grant-1',
    businessId: 'biz-1',
    locationId: 'loc-1',
    role: { id: 'role-om', key: 'order_manager', name: 'Order Manager' },
    permissions: ['delegation.orders.manage'],
  };
  const actor = {
    userId: 'user-1',
    businessId: 'biz-1',
    locationId: 'loc-1',
  };

  let hasura: { executeQuery: jest.Mock };
  let orders: {
    cancelOrder: jest.Mock;
    completePreparation: jest.Mock;
  };
  let orderStatus: { updateOrderStatus: jest.Mock };
  let service: DelegateOrdersService;

  beforeEach(() => {
    hasura = { executeQuery: jest.fn() };
    orders = {
      cancelOrder: jest.fn().mockResolvedValue({ success: true }),
      completePreparation: jest.fn().mockResolvedValue({ success: true }),
    };
    orderStatus = {
      updateOrderStatus: jest.fn().mockResolvedValue({ id: 'ord-1' }),
    };
    service = new DelegateOrdersService(
      hasura as any,
      orders as any,
      orderStatus as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
  });

  function stubOrderInLocation() {
    hasura.executeQuery.mockResolvedValue({
      orders_by_pk: {
        id: 'ord-1',
        business_id: 'biz-1',
        business_location_id: 'loc-1',
      },
    });
  }

  it('routes cancelled through cancelOrder so holds and inventory are released', async () => {
    stubOrderInLocation();

    await expect(service.updateStatus(ctx, 'ord-1', 'cancelled')).resolves.toEqual({
      success: true,
    });

    expect(orders.cancelOrder).toHaveBeenCalledWith(
      {
        orderId: 'ord-1',
        cancellationReasonId: 13,
        notes: 'Cancelled by business delegate',
      },
      actor
    );
    expect(orderStatus.updateOrderStatus).not.toHaveBeenCalled();
    expect(orders.completePreparation).not.toHaveBeenCalled();
  });

  it('routes ready_for_pickup through completePreparation', async () => {
    stubOrderInLocation();

    await service.updateStatus(ctx, 'ord-1', 'ready_for_pickup');

    expect(orders.completePreparation).toHaveBeenCalledWith(
      { orderId: 'ord-1' },
      actor
    );
    expect(orders.cancelOrder).not.toHaveBeenCalled();
    expect(orderStatus.updateOrderStatus).not.toHaveBeenCalled();
  });

  it('blocks confirmed because confirm requires a time slot', async () => {
    stubOrderInLocation();

    await expect(service.updateStatus(ctx, 'ord-1', 'confirmed')).rejects.toThrow(
      /time slot/
    );
    expect(orders.cancelOrder).not.toHaveBeenCalled();
    expect(orderStatus.updateOrderStatus).not.toHaveBeenCalled();
  });

  it('keeps other statuses on updateOrderStatus', async () => {
    stubOrderInLocation();

    await expect(service.updateStatus(ctx, 'ord-1', 'preparing')).resolves.toEqual({
      success: true,
      order: { id: 'ord-1' },
      message: 'Order status updated successfully',
    });
    expect(orderStatus.updateOrderStatus).toHaveBeenCalledWith(
      'ord-1',
      'preparing',
      actor
    );
    expect(orders.cancelOrder).not.toHaveBeenCalled();
  });

  it('does not change status when the order is outside the location', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders_by_pk: {
        id: 'ord-2',
        business_id: 'biz-1',
        business_location_id: 'loc-other',
      },
    });

    await expect(
      service.updateStatus(ctx, 'ord-2', 'cancelled')
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
    expect(orders.cancelOrder).not.toHaveBeenCalled();
    expect(orderStatus.updateOrderStatus).not.toHaveBeenCalled();
  });
});

describe('DelegateOrdersService pickup, chat, and sales scope', () => {
  const ctx: DelegationAccessContext = {
    userId: 'user-1',
    delegationId: 'grant-1',
    businessId: 'biz-1',
    locationId: 'loc-1',
    role: { id: 'role-om', key: 'order_manager', name: 'Order Manager' },
    permissions: ['delegation.orders.manage'],
  };
  const actor = {
    userId: 'user-1',
    businessId: 'biz-1',
    locationId: 'loc-1',
  };

  let hasura: { executeQuery: jest.Mock };
  let orders: { failPickup: jest.Mock };
  let messaging: { getOrderMessagesForActor: jest.Mock };
  let sales: { getSales: jest.Mock };
  let service: DelegateOrdersService;

  beforeEach(() => {
    hasura = { executeQuery: jest.fn() };
    orders = { failPickup: jest.fn().mockResolvedValue({ success: true }) };
    messaging = {
      getOrderMessagesForActor: jest.fn().mockResolvedValue([{ id: 'm1' }]),
    };
    sales = { getSales: jest.fn().mockResolvedValue({ period: 'today' }) };
    service = new DelegateOrdersService(
      hasura as any,
      orders as any,
      {} as any,
      {} as any,
      messaging as any,
      {} as any,
      {} as any,
      sales as any,
      {} as any
    );
  });

  it('fails a pickup only after the order is in the assigned location', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders_by_pk: {
        id: 'ord-1',
        business_id: 'biz-1',
        business_location_id: 'loc-1',
      },
    });

    await service.failPickup(ctx, 'ord-1', { failure_reason_id: 'reason-1' });

    expect(orders.failPickup).toHaveBeenCalledWith(
      { orderId: 'ord-1', failure_reason_id: 'reason-1', notes: undefined },
      actor
    );
  });

  it('does not fail a pickup or read chat for another location', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders_by_pk: {
        id: 'ord-2',
        business_id: 'biz-1',
        business_location_id: 'loc-other',
      },
    });

    await expect(
      service.failPickup(ctx, 'ord-2', { failure_reason_id: 'reason-1' })
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
    await expect(service.messages(ctx, 'ord-2')).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
    expect(orders.failPickup).not.toHaveBeenCalled();
    expect(messaging.getOrderMessagesForActor).not.toHaveBeenCalled();
  });

  it('loads sales for the delegated location only', async () => {
    hasura.executeQuery.mockResolvedValue({
      business_locations_by_pk: { id: 'loc-1', business_id: 'biz-1' },
    });

    await expect(
      service.sales(ctx, { period: 'today', status: 'all' })
    ).resolves.toEqual({ period: 'today' });
    expect(sales.getSales).toHaveBeenCalledWith(
      { businessId: 'biz-1', locationId: 'loc-1' },
      { period: 'today', status: 'all' }
    );
  });
});
