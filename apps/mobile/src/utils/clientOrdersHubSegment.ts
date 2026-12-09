import type { Order } from '../types/agent';
import {
  type OrderHubFilter,
  matchesOrderHub,
  orderToPhaseInput,
  resolveOrderPhase,
} from './orderPhase';

/**
 * First segment to show on the buyer's My orders tab: Action when something
 * needs the buyer, else Waiting, else All. Never an empty tab when orders exist.
 */
export function pickInitialClientOrdersSegment(
  orders: Order[]
): OrderHubFilter {
  const phases = orders.map((order) =>
    resolveOrderPhase(orderToPhaseInput(order), 'client')
  );
  if (phases.some((info) => matchesOrderHub(info, 'action_needed'))) {
    return 'action_needed';
  }
  if (phases.some((info) => matchesOrderHub(info, 'waiting'))) {
    return 'waiting';
  }
  return 'all';
}
