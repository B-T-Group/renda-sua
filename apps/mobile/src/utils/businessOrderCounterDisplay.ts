import type { TFunction } from 'i18next';
import type { BusinessOrder } from '../types/business/orders';
import type { OrderItem } from '../types/agent';
import { foodServiceStyle } from './cookedFoodOrder';
import { homeOrderCardFacts } from './businessHomeOrders';
import { hasArrived } from './orderArrived';
import { orderItemImageUrl } from './clientOrderListDisplay';
import { businessOrderLineCount, businessOrderUnitsCount } from './businessOrderListDisplay';

export const COUNTER_QUEUE_LINE_LIMIT = 3;
export const ORDERS_COUNTER_MIN_WIDTH = 700;

export function ordersCounterSplit(width: number): boolean {
  return Number.isFinite(width) && width >= ORDERS_COUNTER_MIN_WIDTH;
}

export function counterLineName(line: OrderItem): string {
  const name = line.item_name?.trim() || line.item?.name?.trim() || '';
  const variant = line.variant_name?.trim();
  if (!name) return '';
  return variant ? `${name} · ${variant}` : name;
}

export function counterLineLabel(line: OrderItem): string {
  const name = counterLineName(line);
  const qty = Number(line.quantity) || 1;
  return name ? `${qty}× ${name}` : `${qty}×`;
}

export function counterQueueLines(order: BusinessOrder, limit = COUNTER_QUEUE_LINE_LIMIT): {
  lines: string[];
  moreCount: number;
} {
  const items = order.order_items ?? [];
  return {
    lines: items.slice(0, limit).map(counterLineLabel),
    moreCount: Math.max(0, items.length - limit),
  };
}

export function counterItemCountLabel(
  order: BusinessOrder,
  t: TFunction
): string {
  const items = businessOrderLineCount(order);
  const units = businessOrderUnitsCount(order);
  if (items <= 1) {
    return units === 1
      ? t('business.orders.counter.oneItem', '1 item')
      : t('business.orders.counter.units', '{{count}} units', { count: units });
  }
  return t('business.orders.counter.itemsUnits', '{{items}} items · {{units}} units', {
    items,
    units,
  });
}

export function counterServiceLabel(order: BusinessOrder, t: TFunction): string {
  const style = foodServiceStyle(order);
  if (style === 'eat_in') {
    const table = order.table_label?.trim();
    return table
      ? t('business.orders.counter.tableEatIn', 'Table {{table}} · Eat in', { table })
      : t('orders.eatIn.eatIn', 'Eat in');
  }
  if (style === 'take_out') return t('orders.eatIn.takeOut', 'Take out');
  const facts = homeOrderCardFacts(order);
  if (facts.fulfillment === 'shipping') return t('orders.fulfillment.shipping', 'Shipping');
  if (facts.fulfillment === 'pickup') return t('orders.fulfillment.pickup', 'Pickup');
  return facts.area
    ? t('business.orders.counter.deliveryArea', 'Delivery · {{area}}', { area: facts.area })
    : t('orders.fulfillment.delivery', 'Delivery');
}

export function counterLineImage(line: OrderItem | undefined): string | null {
  return line ? orderItemImageUrl(line) : null;
}

function dueMs(order: BusinessOrder): number | null {
  const facts = homeOrderCardFacts(order);
  if (!facts.dueAt) return null;
  const ms = new Date(facts.dueAt).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function counterOrderOverdue(order: BusinessOrder, now = Date.now()): boolean {
  const due = dueMs(order);
  if (due == null) return false;
  const status = order.current_status ?? '';
  if (status === 'complete' || status === 'cancelled' || status === 'failed') return false;
  return due < now;
}

/** Unconfirmed, then arrived, then overdue. Newer orders win inside a group. */
export function compareCounterOrders(a: BusinessOrder, b: BusinessOrder, now = Date.now()): number {
  return counterPriority(a, now) - counterPriority(b, now) || newerFirst(a, b);
}

function counterPriority(order: BusinessOrder, now: number): number {
  if (order.current_status === 'pending') return 0;
  if (hasArrived(order)) return 1;
  if (counterOrderOverdue(order, now)) return 2;
  return 3;
}

function newerFirst(a: BusinessOrder, b: BusinessOrder): number {
  return (b.created_at ?? '').localeCompare(a.created_at ?? '');
}
