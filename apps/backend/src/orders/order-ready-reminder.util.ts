/** Minutes before the pickup instant at which the business is asked "is it ready?". */
export type ReadyReminderKind = 15 | 30;

export const READY_REMINDER_FIRST_MINUTES = 30;
export const READY_REMINDER_SECOND_MINUTES = 15;

/** Statuses where the business can still mark the order ready. */
export const READY_REMINDER_STATUSES = ['confirmed', 'preparing'] as const;

/** Only slot orders handed over at the store or collected by an agent. Shipping is carrier-run. */
export const READY_REMINDER_METHODS = ['pickup', 'delivery'] as const;

export interface ReadyReminderPlan {
  /** The reminder to send now, or null when none is due. */
  send: ReadyReminderKind | null;
  /** Earlier reminders already past: claimed so they are never sent late. */
  skip: ReadyReminderKind[];
}

const MINUTE_MS = 60_000;

/**
 * Which reminder is due at `now` for a pickup at `pickupAt`.
 * - more than 30 min away, or already past: nothing
 * - 15 to 30 min away: the 30
 * - under 15 min away: the 15 only (a 30 that was missed is skipped, not sent late)
 */
export function planReadyReminder(now: Date, pickupAt: Date): ReadyReminderPlan {
  const msLeft = pickupAt.getTime() - now.getTime();
  if (!Number.isFinite(msLeft) || msLeft <= 0) return { send: null, skip: [] };
  if (msLeft <= READY_REMINDER_SECOND_MINUTES * MINUTE_MS) {
    return { send: READY_REMINDER_SECOND_MINUTES, skip: [READY_REMINDER_FIRST_MINUTES] };
  }
  if (msLeft <= READY_REMINDER_FIRST_MINUTES * MINUTE_MS) {
    return { send: READY_REMINDER_FIRST_MINUTES, skip: [] };
  }
  return { send: null, skip: [] };
}

export interface ReadyReminderOrderFacts {
  current_status?: string | null;
  fulfillment_timing?: string | null;
  fulfillment_method?: string | null;
  pay_after_merchant_confirm?: boolean | null;
  payment_status?: string | null;
}

/**
 * Whether an order is in scope for the reminders. Scheduled orders are never
 * auto-marked ready (only ASAP cooked food is), so no auto-ready check is needed.
 * A pay-after order the client has not paid yet is not ready to prepare.
 */
export function isReadyReminderEligible(order: ReadyReminderOrderFacts): boolean {
  if (!(READY_REMINDER_STATUSES as readonly string[]).includes(order.current_status ?? '')) {
    return false;
  }
  if (order.fulfillment_timing !== 'scheduled') return false;
  if (!(READY_REMINDER_METHODS as readonly string[]).includes(order.fulfillment_method ?? '')) {
    return false;
  }
  if (order.pay_after_merchant_confirm === true) {
    return order.payment_status === 'paid' || order.payment_status === 'authorized';
  }
  return true;
}
