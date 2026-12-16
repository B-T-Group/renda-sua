import { isTerminalOrderStatus } from './orderListGrouping';

/** Live-ish order status without a subscription: one cheap GET /orders/:id this often. */
export const ORDER_STATUS_POLL_MS = 15_000;

/** Poll only while the order can still change on its own. */
export function shouldPollOrderStatus(status: string | null | undefined): boolean {
  return !!status && !isTerminalOrderStatus(status);
}
