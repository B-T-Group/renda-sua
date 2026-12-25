import { describe, expect, it } from 'vitest';
import {
  businessSalesCacheKey,
  businessSalesPath,
  legacyListNeeded,
  salesNeeded,
  salesOrderToBusinessOrder,
  salesStateFromNavParams,
  selectPeriod,
  selectView,
} from './businessOrderSales';
import { businessOrderItemsAmount } from './businessOrderAmount';
import { navigateBusinessOrdersTab } from './navigateBusinessTabs';
import type { BusinessSalesOrder } from '../types/business/orderSales';

describe('business sales endpoint', () => {
  it('owner calls GET /orders/sales with period, status and location', () => {
    expect(businessSalesPath('owner', { period: 'today' })).toBe('/orders/sales?period=today');
    expect(businessSalesPath('owner', { period: '7d', status: 'completed', locationId: 'loc-1' })).toBe(
      '/orders/sales?period=7d&status=completed&location=loc-1'
    );
  });

  it('delegate calls GET /delegate/orders/sales and never sends a location', () => {
    expect(businessSalesPath('delegate', { period: 'yesterday', locationId: 'loc-1' })).toBe(
      '/delegate/orders/sales?period=yesterday'
    );
  });

  it('cache key is per mode, period, status and location (delegate ignores location)', () => {
    expect(businessSalesCacheKey('owner', { period: 'today' })).toBe('owner|today|all|');
    expect(businessSalesCacheKey('owner', { period: 'today', locationId: 'a' })).not.toBe(
      businessSalesCacheKey('owner', { period: 'today' })
    );
    expect(businessSalesCacheKey('delegate', { period: 'today', locationId: 'a' })).toBe(
      businessSalesCacheKey('delegate', { period: 'today' })
    );
  });
});

describe('period and view rules', () => {
  it('All + Orders uses the existing list and never needs sales', () => {
    expect(legacyListNeeded({ period: 'all', view: 'orders' })).toBe(true);
    expect(salesNeeded({ period: 'all', view: 'orders' })).toBe(false);
  });

  it('a bounded period needs sales and not the paginated list', () => {
    for (const period of ['today', 'yesterday', '7d', '30d'] as const) {
      expect(salesNeeded({ period, view: 'orders' })).toBe(true);
      expect(legacyListNeeded({ period, view: 'orders' })).toBe(false);
    }
  });

  it('switching to By item on All moves to Today; otherwise keeps the period', () => {
    expect(selectView({ period: 'all', view: 'orders' }, 'items')).toEqual({ period: 'today', view: 'items' });
    expect(selectView({ period: '7d', view: 'orders' }, 'items')).toEqual({ period: '7d', view: 'items' });
    expect(selectView({ period: '7d', view: 'items' }, 'orders')).toEqual({ period: '7d', view: 'orders' });
  });

  it('By item ignores All', () => {
    expect(selectPeriod({ period: 'today', view: 'items' }, 'all')).toEqual({ period: 'today', view: 'items' });
    expect(selectPeriod({ period: 'today', view: 'orders' }, 'all')).toEqual({ period: 'all', view: 'orders' });
  });
});

describe('Home tap-through params', () => {
  it('maps today + orders and today + items', () => {
    expect(salesStateFromNavParams({ initialPeriod: 'today', initialView: 'orders', salesNavAt: 1 })).toEqual({
      period: 'today',
      view: 'orders',
    });
    expect(salesStateFromNavParams({ initialPeriod: 'today', initialView: 'items', salesNavAt: 1 })).toEqual({
      period: 'today',
      view: 'items',
    });
  });

  it('ignores plain Orders params and bad values', () => {
    expect(salesStateFromNavParams(undefined)).toBeNull();
    expect(salesStateFromNavParams({})).toBeNull();
    expect(salesStateFromNavParams({ initialPeriod: 'week' })).toBeNull();
    expect(salesStateFromNavParams({ initialPeriod: 'all', initialView: 'items' })).toEqual({
      period: 'today',
      view: 'items',
    });
  });

  it('navigateBusinessOrdersTab forwards the queue chip (pay-after confirm → Prep)', () => {
    const calls: unknown[] = [];
    const nav = { navigate: (arg: unknown) => calls.push(arg) } as never;
    navigateBusinessOrdersTab(nav, { queue: 'prep' });
    expect(calls[0]).toMatchObject({
      name: 'BusinessMainTabs',
      params: { screen: 'BusinessOrders', params: { queue: 'prep' } },
    });
  });

  it('navigateBusinessOrdersTab forwards the sales params and still clears cash mode', () => {
    const calls: unknown[] = [];
    const nav = { navigate: (arg: unknown) => calls.push(arg) } as never;
    navigateBusinessOrdersTab(nav, {
      initialPeriod: 'today',
      initialView: 'items',
      salesNavAt: 42,
      ordersNavAt: 99,
    });
    expect(calls[0]).toMatchObject({
      name: 'BusinessMainTabs',
      params: {
        screen: 'BusinessOrders',
        params: {
          cashReconciliation: false,
          initialPeriod: 'today',
          initialView: 'items',
          salesNavAt: 42,
          ordersNavAt: 99,
        },
      },
    });
  });
});

describe('sales order row mapping', () => {
  const row: BusinessSalesOrder = {
    id: 'o1',
    orderNumber: 'RS-1',
    createdAt: '2026-12-22T10:00:00Z',
    currentStatus: 'complete',
    currency: 'XAF',
    businessLocationId: null,
    businessLocationName: null,
    clientName: 'Awa Ngo',
    fulfillmentMethod: 'pickup',
    fulfillmentTiming: 'asap',
    paymentTiming: 'pay_now',
    paymentStatus: 'paid',
    paymentMethod: null,
    reconciliationStatus: null,
    eatIn: false,
    tableLabel: null,
    isCookedFoodPickup: false,
    pricingVersion: 2,
    merchantAmount: 5000,
    itemTaxAmount: 962.5,
    itemCount: 3,
    items: [
      { id: 'l1', itemId: 'i1', itemVariantId: null, itemName: 'Riz', variantName: 'Grand', quantity: 2, thumbnailUrl: 'https://x/y.jpg' },
      { id: 'l2', itemId: 'i2', itemVariantId: null, itemName: 'Jus', variantName: null, quantity: 1, thumbnailUrl: null },
    ],
  };

  it('shows the business amount, never a buyer total or service fee', () => {
    const order = salesOrderToBusinessOrder(row);
    expect(order.order_number).toBe('RS-1');
    expect(businessOrderItemsAmount(order)).toBe(5000);
    expect((order as unknown as Record<string, unknown>).service_fee).toBeUndefined();
    expect((order as unknown as Record<string, unknown>).total_amount).toBeUndefined();
    expect(order.client?.user?.first_name).toBe('Awa Ngo');
    expect(order.order_items).toHaveLength(2);
    expect(order.order_items[0].variant_snapshot?.image_url).toBe('https://x/y.jpg');
  });
});
