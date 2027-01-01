/** Pure helpers for the scheduled-order "Is it ready?" reminder dialog. */

const MAX_ITEM_NAME_CHARS = 40;

/** Statuses where the business can still mark the order ready. */
const ACTIONABLE_STATUSES = new Set(['confirmed', 'preparing']);

/** Already past "ready": nothing left to ask. */
const ALREADY_READY_STATUSES = new Set([
  'ready_for_pickup',
  'assigned_to_agent',
  'picked_up',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'complete',
  'completed',
]);

const CLOSED_STATUSES = new Set([
  'cancelled',
  'canceled',
  'failed',
  'refunded',
  'rejected',
  'declined',
]);

export type ReadyReminderOrderState =
  | 'actionable'
  | 'already_ready'
  | 'closed'
  | 'not_ready_to_mark';

/** What the dialog should offer for an order in this status. */
export function classifyReadyReminderStatus(
  status: string | null | undefined
): ReadyReminderOrderState {
  const s = (status ?? '').trim().toLowerCase();
  if (ACTIONABLE_STATUSES.has(s)) return 'actionable';
  if (ALREADY_READY_STATUSES.has(s)) return 'already_ready';
  if (CLOSED_STATUSES.has(s)) return 'closed';
  return 'not_ready_to_mark';
}

/** "Jollof Rice", or "Jollof Rice +2" when the order has more lines (same as the push body). */
export function formatReminderItemLabel(itemName: string, itemCount: number): string {
  const trimmed = itemName.trim();
  if (!trimmed) return '';
  const name =
    trimmed.length > MAX_ITEM_NAME_CHARS
      ? `${trimmed.slice(0, MAX_ITEM_NAME_CHARS - 1).trimEnd()}…`
      : trimmed;
  const extra = Math.max(0, Math.floor(itemCount || 0) - 1);
  return extra > 0 ? `${name} +${extra}` : name;
}

/**
 * French typographic clock: "8 h 30", "14 h 30", or "8 h" on the hour.
 * Non-breaking spaces around "h", same convention as clockLabel in businessHomeOrders.
 */
export function formatFrenchClock(hour: number, minute: number): string {
  const h = String(hour);
  return minute === 0 ? `${h}\u00a0h` : `${h}\u00a0h\u00a0${String(minute).padStart(2, '0')}`;
}

/** Local clock time of the pickup instant, e.g. "8:30 AM" (EN) or "8 h 30" (FR). */
export function formatReminderPickupTime(
  pickupAt: string | null | undefined,
  language: string
): string | null {
  if (!pickupAt) return null;
  const date = new Date(pickupAt);
  if (Number.isNaN(date.getTime())) return null;
  if (language.toLowerCase().startsWith('fr')) {
    return formatFrenchClock(date.getHours(), date.getMinutes());
  }
  return date
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    .replace(/\u202f/g, ' ');
}

/** Dedupe key for one reminder (a later reminder for the same order replaces the earlier one). */
export function readyReminderKey(orderId: string, reminderKind: number | null): string {
  return `${orderId}:${reminderKind ?? ''}`;
}
