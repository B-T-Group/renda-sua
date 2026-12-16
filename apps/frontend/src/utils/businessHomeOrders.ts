import type { BusinessOrder } from '../hooks/useBusinessOrders';
import { isCancelledOrderStatus, isCompletedOrderStatus } from './orderListGrouping';
import { orderToPhaseInput, resolveOrderPhase, type OrderPhaseSource } from './orderPhase';

/** Needs you cards on Home before "See all": a scrolling row below md, a grid from md. */
export const HOME_NEEDS_YOU_LIMIT = 10;
export const HOME_NEEDS_YOU_LIMIT_WIDE = 6;
/** Compact In progress rows under the cards. */
export const HOME_IN_PROGRESS_LIMIT = 3;

export const CASH_RECONCILIATION_STATUS = 'pending_manual_reconciliation';

/** Refund outcomes that need nothing more from the business (not `refund_requested`). */
export const RESOLVED_REFUND_ORDER_STATUSES = [
  'refund_approved_full',
  'refund_approved_partial',
  'refund_approved_replace',
  'refund_processing',
  'refund_rejected',
  'refund_failed',
] as const;

/** The order list type does not declare every phase field the API returns. */
export type HomeOrderItem = BusinessOrder['order_items'][number] & {
  variant_name?: string | null;
  variant_snapshot?: { image_url?: string | null } | null;
  item?: {
    name?: string | null;
    item_images?: Array<{
      image_url?: string | null;
      display_url?: string | null;
      image_type?: string | null;
      display_order?: number | null;
    }> | null;
  } | null;
};

export type HomeOrder = Omit<BusinessOrder, 'order_items'> & {
  order_items?: HomeOrderItem[];
  fulfillment_method?: string | null;
  payment_timing?: string | null;
  reconciliation_status?: string | null;
  pickup_by?: string | null;
  pickup_due_at?: string | null;
  promised_fulfill_by?: string | null;
  promised_ready_at?: string | null;
};

export interface HomeOrdersSplit {
  needsYou: HomeOrder[];
  inProgress: HomeOrder[];
  shownNeedsYou: HomeOrder[];
  shownInProgress: HomeOrder[];
  total: number;
}

export function isResolvedRefundStatus(status: string | null | undefined): boolean {
  return RESOLVED_REFUND_ORDER_STATUSES.includes(status as (typeof RESOLVED_REFUND_ORDER_STATUSES)[number]);
}

export function isCashReconciliationOrder(order: HomeOrder): boolean {
  return order.reconciliation_status === CASH_RECONCILIATION_STATUS;
}

/** Live for Home: not cancelled, completed or a resolved refund. Cash still to reconcile stays in. */
export function isLiveHomeOrder(order: HomeOrder): boolean {
  if (isCashReconciliationOrder(order)) return true;
  const status = order.current_status || '';
  return !(isCancelledOrderStatus(status) || isCompletedOrderStatus(status) || isResolvedRefundStatus(status));
}

function phaseOf(order: HomeOrder) {
  return resolveOrderPhase(orderToPhaseInput(order as unknown as OrderPhaseSource), 'business');
}

function createdAtMs(order: HomeOrder): number {
  const ms = new Date(order.created_at).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function byOldestFirst(a: HomeOrder, b: HomeOrder): number {
  return createdAtMs(a) - createdAtMs(b) || String(a.order_number).localeCompare(String(b.order_number));
}

export function mergeOrdersById(...lists: HomeOrder[][]): HomeOrder[] {
  const seen = new Set<string>();
  const out: HomeOrder[] = [];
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
  orders: HomeOrder[],
  needsYouLimit = HOME_NEEDS_YOU_LIMIT,
  inProgressLimit = HOME_IN_PROGRESS_LIMIT
): HomeOrdersSplit {
  const live = orders.filter(isLiveHomeOrder);
  const needsYou = live.filter((o) => phaseOf(o).hubGroup === 'action_needed').sort(byOldestFirst);
  const inProgress = live.filter((o) => phaseOf(o).hubGroup !== 'action_needed').sort(byOldestFirst);
  return {
    needsYou,
    inProgress,
    shownNeedsYou: needsYou.slice(0, needsYouLimit),
    shownInProgress: inProgress.slice(0, inProgressLimit),
    total: needsYou.length + inProgress.length,
  };
}

export interface HomeOrderCopy {
  key: string;
  options?: Record<string, unknown>;
}

const K = 'business.home.orders.status';

/** Short status line under an order number on Home. */
export function homeOrderStatusCopy(order: HomeOrder, waitingSince: string): HomeOrderCopy {
  const status = order.current_status || '';
  const pickup = order.fulfillment_method === 'pickup' || order.payment_timing === 'pay_at_pickup';
  if (isCashReconciliationOrder(order)) return { key: `${K}.cashToReconcile` };
  switch (status) {
    case 'pending':
      return { key: `${K}.waitingSince`, options: { time: waitingSince } };
    case 'pending_payment':
      return { key: `${K}.waitingPayment` };
    case 'confirmed':
      return { key: `${K}.accepted` };
    case 'preparing':
    case 'awaiting_shipment':
      return { key: `${K}.preparing` };
    case 'ready_for_pickup':
      return { key: pickup ? `${K}.readyPickup` : `${K}.readyDelivery` };
    case 'assigned_to_agent':
      return { key: `${K}.agentAssigned` };
    case 'picked_up':
    case 'in_transit':
    case 'out_for_delivery':
      return { key: `${K}.onTheWay` };
    case 'shipped':
    case 'in_delivery':
      return { key: `${K}.shipped` };
    case 'awaiting_client_confirmation':
    case 'pending_auto_complete':
      return { key: `${K}.awaitingConfirm` };
    case 'refund_requested':
      return { key: `${K}.refundRequested` };
    default:
      return { key: `${K}.inProgress` };
  }
}

/** Button label for a Needs you row. The button opens the order, where that action is front and center. */
export function homeOrderCtaKey(order: HomeOrder): string {
  const base = 'business.home.orders.cta';
  if (isCashReconciliationOrder(order)) return `${base}.reconcileCash`;
  const { primaryActionId } = phaseOf(order);
  // Ready pickup: the order page's primary action is Pickup follow-up (remind / no-show).
  const pickup = order.fulfillment_method === 'pickup' || order.payment_timing === 'pay_at_pickup';
  if (order.current_status === 'ready_for_pickup' && pickup) return 'orderActions.pickupFollowUp';
  switch (primaryActionId) {
    case 'confirm':
      // The web Home opens the order, where Accept runs its confirm dialogs.
      return `${base}.reviewAccept`;
    case 'mark_ready':
      return `${base}.markReady`;
    case 'open_refunds':
      return `${base}.manageRefund`;
    case 'confirm_pickup':
      return `${base}.confirmPickup`;
    case 'collect_pickup_payment':
      return `${base}.collectPayment`;
    default:
      return `${base}.openOrder`;
  }
}

export function homeOrderTypeKey(order: HomeOrder): string {
  if (order.fulfillment_method === 'shipping') return 'business.home.orders.type.shipping';
  if (order.fulfillment_method === 'pickup' || order.payment_timing === 'pay_at_pickup') {
    return 'business.home.orders.type.pickup';
  }
  return 'business.home.orders.type.delivery';
}

/** "Waiting since": 11:20 in English, 11 h 20 in French. */
export function waitingSinceLabel(createdAt: string, language: string): string {
  const date = new Date(createdAt);
  if (!Number.isFinite(date.getTime())) return '';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return language.startsWith('fr') ? `${hours}\u00a0h\u00a0${minutes}` : `${hours}:${minutes}`;
}

export interface HomeOrderCardFacts {
  imageUrl: string | null;
  itemName: string;
  quantity: number;
  moreItems: number;
  fulfillment: 'pickup' | 'delivery' | 'shipping';
  area: string | null;
  note: string | null;
  dueAt: string | null;
}

function firstLineImage(line: HomeOrderItem | undefined): string | null {
  if (!line) return null;
  const snapshot = line.variant_snapshot?.image_url?.trim();
  if (snapshot) return snapshot;
  const images = [...(line.item?.item_images ?? [])].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  );
  const main = images.find((img) => img.image_type === 'main' || img.image_type === 'primary') ?? images[0];
  return main?.display_url?.trim() || main?.image_url?.trim() || null;
}

function lineName(line: HomeOrderItem | undefined): string {
  const name = line?.item_name?.trim() || line?.item?.name?.trim() || '';
  const variant = line?.variant_name?.trim();
  return name && variant ? `${name} \u00b7 ${variant}` : name;
}

export function homeOrderCardFacts(order: HomeOrder): HomeOrderCardFacts {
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
  const area = fulfillment === 'delivery' ? [neighbourhood, city].filter(Boolean).join(', ') || null : null;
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

/** Same clock format as "Waiting since": 11:20 in English, 11 h 20 in French. */
export const clockLabel = waitingSinceLabel;
