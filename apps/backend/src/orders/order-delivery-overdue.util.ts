import { DateTime } from 'luxon';

/** Hours between steps of the overdue schedule. */
export const DELIVERY_OVERDUE_STEP_HOURS = 24;
/** Party notices: step 0 (first notice) and steps 1, 2 (daily reminders). */
export const DELIVERY_OVERDUE_MAX_NOTICES = 3;
/** Step at which ops get the escalation and the schedule ends. */
export const DELIVERY_OVERDUE_ESCALATION_STEP = 3;
/** Party notices go out between 08:00 and 20:59 in the order's timezone. */
export const DELIVERY_OVERDUE_DAY_START_HOUR = 8;
export const DELIVERY_OVERDUE_DAY_END_HOUR = 21;

export type DeliveryOverdueAction =
  | { kind: 'none' }
  | { kind: 'notice'; step: number; fromSent: number }
  | { kind: 'escalate' };

export interface DeliveryOverdueState {
  delivery_overdue_at: string | null;
  delivery_overdue_notices_sent: number | null;
  delivery_overdue_escalated_at: string | null;
}

/** Whole steps elapsed since the order went overdue (0 on the first day). */
export function overdueStep(overdueAt: Date, now: Date): number {
  const elapsed = now.getTime() - overdueAt.getTime();
  if (elapsed < 0) return 0;
  return Math.floor(elapsed / (DELIVERY_OVERDUE_STEP_HOURS * 60 * 60 * 1000));
}

export function isLocalDaytime(now: Date, timezone: string): boolean {
  const local = DateTime.fromJSDate(now, { zone: timezone });
  const hour = local.isValid ? local.hour : now.getUTCHours();
  return (
    hour >= DELIVERY_OVERDUE_DAY_START_HOUR && hour < DELIVERY_OVERDUE_DAY_END_HOUR
  );
}

/**
 * What the hourly sweep should do for one overdue order. At most one action
 * per sweep. A notice that was due while it was night is sent the next
 * daytime hour; missed steps are not replayed (fromSent -> step + 1 skips them).
 */
export function planDeliveryOverdue(
  state: DeliveryOverdueState,
  now: Date,
  timezone: string
): DeliveryOverdueAction {
  if (!state.delivery_overdue_at || state.delivery_overdue_escalated_at) {
    return { kind: 'none' };
  }
  const overdueAt = new Date(state.delivery_overdue_at);
  if (Number.isNaN(overdueAt.getTime())) return { kind: 'none' };
  if (!isLocalDaytime(now, timezone)) return { kind: 'none' };
  const step = overdueStep(overdueAt, now);
  if (step >= DELIVERY_OVERDUE_ESCALATION_STEP) return { kind: 'escalate' };
  const sent = Math.max(0, Number(state.delivery_overdue_notices_sent) || 0);
  if (sent > step || sent >= DELIVERY_OVERDUE_MAX_NOTICES) return { kind: 'none' };
  return { kind: 'notice', step, fromSent: sent };
}
