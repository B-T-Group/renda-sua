import type { Order } from '../types/agent';
import { isCookedFoodOrderSnapshot } from './cookedFoodOrder';
import { partitionOrdersByActivity } from './orderListGrouping';
import {
  orderToPhaseInput,
  resolveOrderPhase,
  type OrderPrimaryActionId,
} from './orderPhase';

export const CLIENT_HOME_ORDERS_CAP = 2;

export type ClientHomeOrdersLane = 'shop' | 'food' | 'exports' | 'rentals';

export interface SelectClientHomeOrdersOptions {
  lane?: ClientHomeOrdersLane;
  cap?: number;
}

const NEEDS_CLIENT_ACTIONS = new Set<OrderPrimaryActionId>([
  'pay',
  'send_pin',
  'confirm_receipt',
  'complete',
]);

const IN_MOTION_STATUSES = new Set([
  'ready_for_pickup',
  'assigned_to_agent',
  'picked_up',
  'in_transit',
  'out_for_delivery',
  'awaiting_client_confirmation',
  'pending_auto_complete',
  'shipped',
  'in_delivery',
]);

export type ClientHomeOrderRank = 0 | 1 | 2;

export interface SelectClientHomeOrdersResult {
  selected: Order[];
  totalActive: number;
}

/** Lower rank = higher priority on the home strip. */
export function clientHomeOrderRank(order: Order): ClientHomeOrderRank {
  const info = resolveOrderPhase(orderToPhaseInput(order), 'client');
  if (
    info.hubGroup === 'action_needed' ||
    NEEDS_CLIENT_ACTIONS.has(info.primaryActionId)
  ) {
    return 0;
  }
  const status = order.current_status || '';
  if (IN_MOTION_STATUSES.has(status)) return 1;
  return 2;
}

function orderRecencyMs(order: Order): number {
  const raw =
    (order as { updated_at?: string | null }).updated_at ||
    (order as { created_at?: string | null }).created_at ||
    '';
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

function matchesLane(order: Order, lane: ClientHomeOrdersLane | undefined): boolean {
  if (lane == null) return true;
  if (lane === 'exports' || lane === 'rentals') return false;
  const food = isCookedFoodOrderSnapshot(order);
  if (lane === 'food') return food;
  return !food;
}

/**
 * Active client orders for browse home: needs-client first, then in-motion,
 * then waiting/preparing. Cap at `CLIENT_HOME_ORDERS_CAP`.
 * Lane scopes Shop vs Food; Exports/Rentals get an empty sale-order strip.
 */
export function selectClientHomeOrders(
  orders: Order[],
  options: SelectClientHomeOrdersOptions = {}
): SelectClientHomeOrdersResult {
  const cap = options.cap ?? CLIENT_HOME_ORDERS_CAP;
  if (options.lane === 'exports' || options.lane === 'rentals') {
    return { selected: [], totalActive: 0 };
  }
  const { active } = partitionOrdersByActivity(orders);
  const laneActive = active.filter((order) => matchesLane(order, options.lane));
  const sorted = [...laneActive].sort((a, b) => {
    const rankDiff = clientHomeOrderRank(a) - clientHomeOrderRank(b);
    if (rankDiff !== 0) return rankDiff;
    return orderRecencyMs(b) - orderRecencyMs(a);
  });
  return {
    selected: sorted.slice(0, Math.max(0, cap)),
    totalActive: laneActive.length,
  };
}
