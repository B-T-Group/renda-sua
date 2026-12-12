import type { OrderPrimaryActionId } from './orderPhase';

/**
 * Only "confirm receipt" finishes from the Home card. Complete order opens the order,
 * where the slide (or the Pay now step) lives, so a stray tap never completes a pickup.
 */
export function isInlineHomeCtaAction(action: OrderPrimaryActionId): boolean {
  return action === 'confirm_receipt';
}
