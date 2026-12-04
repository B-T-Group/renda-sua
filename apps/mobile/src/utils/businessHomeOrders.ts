import type { BusinessOrder } from '../types/business/orders';
import type { OrderItem } from '../types/agent';
import { getBusinessOrderActions } from './businessOrderActions';
import {
  isCancelledOrderStatus,
  isCompletedOrderStatus,
  isResolvedRefundOrderStatus,
} from './orderListGrouping';
import { orderToPhaseInput, resolveOrderPhase } from './orderPhase';

/** Needs you cards on Home before "See all": swiped on a phone, a grid on a tablet. */
export const HOME_NEEDS_YOU_LIMIT = 10;
export const HOME_NEEDS_YOU_LIMIT_WIDE = 6;
/** Compact In progress rows under the cards. */
export const HOME_IN_PROGRESS_LIMIT = 3;

export const CASH_RECONCILIATION_STATUS = 'pending_manual_reconciliation';

export interface HomeOrdersSplit {
  /** Every order waiting on the business, oldest first. */
  needsYou: BusinessOrder[];
  /** Every other live order, oldest first. */
  inProgress: BusinessOrder[];
  /** What fits on Home. */
  shownNeedsYou: BusinessOrder[];
  shownInProgress: BusinessOrder[];
  /** needsYou + inProgress, i.e. what "See all" stands for. */
  total: number;
}

export function isCashReconciliationOrder(order: Pick<BusinessOrder, 'reconciliation_status'>): boolean {
  return order.reconciliation_status === CASH_RECONCILIATION_STATUS;
}

/**
 * A live order for Home: not cancelled, not a resolved refund, not completed.
 * A completed order that still has a pending cash reconciliation stays in,
 * because the business has to act on it.
 */
export function isLiveHomeOrder(order: BusinessOrder): boolean {
  if (isCashReconciliationOrder(order)) return true;
  const status = order.current_status || '';
  return !(
    isCancelledOrderStatus(status) ||
    isResolvedRefundOrderStatus(status) ||
    isCompletedOrderStatus(status)
  );
}

function isNeedsYou(order: BusinessOrder): boolean {
  return resolveOrderPhase(orderToPhaseInput(order), 'business').hubGroup === 'action_needed';
}

function createdAtMs(order: BusinessOrder): number {
  const ms = new Date(order.created_at).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/** Oldest first; ties fall back to the order number so the list does not jump. */
export function byOldestFirst(a: BusinessOrder, b: BusinessOrder): number {
  return createdAtMs(a) - createdAtMs(b) || String(a.order_number).localeCompare(String(b.order_number));
}

/** Merge lists of orders, keeping the first copy of each id. */
export function mergeOrdersById(...lists: BusinessOrder[][]): BusinessOrder[] {
  const seen = new Set<string>();
  const out: BusinessOrder[] = [];
  for (const list of lists) {
    for (const order of list) {
      if (seen.has(order.id)) continue;
      seen.add(order.id);
      out.push(order);
    }
  }
  return out;
}

export function splitHomeOrders(
  orders: BusinessOrder[],
  needsYouLimit = HOME_NEEDS_YOU_LIMIT,
  inProgressLimit = HOME_IN_PROGRESS_LIMIT
): HomeOrdersSplit {
  const live = orders.filter(isLiveHomeOrder);
  const needsYou = live.filter(isNeedsYou).sort(byOldestFirst);
  const inProgress = live.filter((order) => !isNeedsYou(order)).sort(byOldestFirst);
  const shownNeedsYou = needsYou.slice(0, needsYouLimit);
  const shownInProgress = inProgress.slice(0, inProgressLimit);
  return {
    needsYou,
    inProgress,
    shownNeedsYou,
    shownInProgress,
    total: needsYou.length + inProgress.length,
  };
}

export interface HomeOrderCopy {
  key: string;
  defaultValue: string;
  options?: Record<string, unknown>;
}

const K = 'business.home.orders.status';

/** Short status line under an order number on Home. Read-only wording. */
export function homeOrderStatusCopy(order: BusinessOrder, waitingSince: string): HomeOrderCopy {
  const status = order.current_status || '';
  const pickup =
    order.fulfillment_method === 'pickup' || order.payment_timing === 'pay_at_pickup';

  if (isCashReconciliationOrder(order)) {
    return { key: `${K}.cashToReconcile`, defaultValue: 'Cash to reconcile' };
  }
  switch (status) {
    case 'pending':
      return { key: `${K}.waitingSince`, defaultValue: 'Waiting since {{time}}', options: { time: waitingSince } };
    case 'pending_payment':
      return { key: `${K}.waitingPayment`, defaultValue: 'Waiting for payment' };
    case 'confirmed':
      return { key: `${K}.accepted`, defaultValue: 'Accepted' };
    case 'preparing':
    case 'awaiting_shipment':
      return { key: `${K}.preparing`, defaultValue: 'Preparing' };
    case 'ready_for_pickup':
      return pickup
        ? { key: `${K}.readyPickup`, defaultValue: 'Ready · waiting for the customer' }
        : { key: `${K}.readyDelivery`, defaultValue: 'Ready · waiting for an agent' };
    case 'assigned_to_agent':
      return { key: `${K}.agentAssigned`, defaultValue: 'Agent assigned, heading to the store' };
    case 'picked_up':
    case 'in_transit':
    case 'out_for_delivery':
      return { key: `${K}.onTheWay`, defaultValue: 'With agent, on the way' };
    case 'shipped':
    case 'in_delivery':
      return { key: `${K}.shipped`, defaultValue: 'Shipped' };
    case 'awaiting_client_confirmation':
    case 'pending_auto_complete':
      return { key: `${K}.awaitingConfirm`, defaultValue: 'Delivered · waiting for the customer to confirm' };
    case 'refund_requested':
      return { key: `${K}.refundRequested`, defaultValue: 'Refund requested' };
    default:
      return { key: `${K}.inProgress`, defaultValue: 'In progress' };
  }
}

/** Compact button label for a row, from the active-order card CTA key. */
export function homeOrderCtaCopy(ctaKey: string, fallback: string): HomeOrderCopy {
  const suffix = ctaKey.split('.').pop() ?? '';
  // Ready pickup: the primary action is the existing pickup follow-up (remind / no-show).
  if (suffix === 'confirmPickup') {
    return { key: 'orderActions.pickupFollowUp', defaultValue: 'Pickup follow-up' };
  }
  const map: Record<string, string> = {
    accept: 'Accept',
    markReady: 'Mark ready',
    collectPayment: 'Collect payment',
    manageRefund: 'Manage refund',
    reconcileCash: 'Reconcile cash',
    openOrder: 'Open',
    viewStatus: 'Open',
    trackDelivery: 'Open',
    pendingPayment: 'Open',
  };
  const label = map[suffix];
  return label
    ? { key: `business.home.orders.cta.${suffix}`, defaultValue: label }
    : { key: ctaKey, defaultValue: fallback };
}

// —— Needs you card facts ——

export interface HomeOrderCardFacts {
  imageUrl: string | null;
  itemName: string;
  /** Quantity of the first line. */
  quantity: number;
  /** Lines beyond the first. */
  moreItems: number;
  fulfillment: 'pickup' | 'delivery' | 'shipping';
  /** Neighbourhood and city for delivery, else null. */
  area: string | null;
  /** Customer note, if any. */
  note: string | null;
  /** ISO time the order should be fulfilled by, if the order carries one. */
  dueAt: string | null;
  /** Business can decline (cancel) it from the card. */
  canDecline: boolean;
}

function firstLineImage(line: OrderItem | undefined): string | null {
  if (!line) return null;
  const snapshot = line.variant_snapshot?.image_url?.trim();
  if (snapshot) return snapshot;
  const images = [...(line.item?.item_images ?? [])].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  );
  const main = images.find((img) => img.image_type === 'main' || img.image_type === 'primary') ?? images[0];
  return main?.display_url?.trim() || main?.image_url?.trim() || null;
}

function lineName(line: OrderItem | undefined): string {
  const name = line?.item_name?.trim() || line?.item?.name?.trim() || '';
  const variant = line?.variant_name?.trim();
  return name && variant ? `${name} · ${variant}` : name;
}

export function homeOrderCardFacts(order: BusinessOrder): HomeOrderCardFacts {
  const lines = order.order_items ?? [];
  const first = lines[0];
  const fulfillment: HomeOrderCardFacts['fulfillment'] =
    order.fulfillment_method === 'shipping'
      ? 'shipping'
      : order.fulfillment_method === 'pickup' || order.payment_timing === 'pay_at_pickup'
        ? 'pickup'
        : 'delivery';
  const address = order.delivery_address;
  const neighbourhood = address?.address_line_2?.trim() || address?.address_line_1?.trim() || '';
  const city = address?.city?.trim() || '';
  const area =
    fulfillment === 'delivery' ? [neighbourhood, city].filter(Boolean).join(', ') || null : null;
  const due =
    (fulfillment === 'pickup' ? order.pickup_by ?? order.pickup_due_at : null) ??
    order.promised_fulfill_by ??
    order.promised_ready_at ??
    null;
  return {
    imageUrl: firstLineImage(first),
    itemName: lineName(first),
    quantity: Number(first?.quantity) || 1,
    moreItems: Math.max(0, lines.length - 1),
    fulfillment,
    area,
    note: order.special_instructions?.trim() || null,
    dueAt: due,
    canDecline: getBusinessOrderActions(order).some((a) => a.id === 'cancel'),
  };
}

/** "12 min", "2 h 5 min", "3 d" (3 j in French), with a non-breaking space before the unit. */
export function waitingDuration(createdAt: string, language: string, now = Date.now()): string {
  const ms = new Date(createdAt).getTime();
  if (!Number.isFinite(ms)) return '';
  const mins = Math.max(1, Math.floor((now - ms) / 60_000));
  const nb = '\u00a0';
  if (mins < 60) return `${mins}${nb}min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    const rest = mins % 60;
    return rest ? `${hours}${nb}h${nb}${rest}${nb}min` : `${hours}${nb}h`;
  }
  return `${Math.floor(hours / 24)}${nb}${language.startsWith('fr') ? 'j' : 'd'}`;
}

/** "Due by": same clock format as "Waiting since" (11:20 / 11 h 20). */
export function clockLabel(iso: string, language: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return language.startsWith('fr') ? `${hours}\u00a0h\u00a0${minutes}` : `${hours}:${minutes}`;
}
