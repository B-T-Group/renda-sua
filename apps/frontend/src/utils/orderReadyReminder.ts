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

export interface OrderReadyReminderPayload {
  orderId: string;
  orderNumber: string;
  itemName: string;
  itemCount: number;
  /** ISO instant the order should be ready by (slot start), when the push carried it. */
  pickupAt: string | null;
  reminderKind: 15 | 30 | null;
  /** Sent to an order-manager delegate (acts through the delegate API). */
  delegate: boolean;
}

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
export function formatReminderItemLabel(
  itemName: string,
  itemCount: number
): string {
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
function formatFrenchClock(hour: number, minute: number): string {
  const h = String(hour);
  return minute === 0 ? `${h}\u00a0h` : `${h}\u00a0h\u00a0${String(minute).padStart(2, '0')}`;
}

function clock(hour: number, minute: number, language: string): string {
  if (language.toLowerCase().startsWith('fr')) {
    return formatFrenchClock(hour, minute);
  }
  return new Date(2000, 0, 1, hour, minute)
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    .replace(/\u202f/g, ' ');
}

/**
 * Clock time to show. Prefers the order's own slot start (the business's wall
 * clock, e.g. "14:30:00"), else the push's pickup instant in the browser zone.
 */
export function formatReminderPickupTime(
  slotStart: string | null | undefined,
  pickupAt: string | null | undefined,
  language: string
): string | null {
  const match = /^(\d{1,2}):(\d{2})/.exec((slotStart ?? '').trim());
  if (match) {
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour <= 23 && minute <= 59) return clock(hour, minute, language);
  }
  if (!pickupAt) return null;
  const date = new Date(pickupAt);
  if (Number.isNaN(date.getTime())) return null;
  return clock(date.getHours(), date.getMinutes(), language);
}

/** Dedupe key for one reminder (a later reminder for the same order replaces the earlier one). */
export function readyReminderKey(
  orderId: string,
  reminderKind: number | null
): string {
  return `${orderId}:${reminderKind ?? ''}`;
}

/** Reads the service worker's `order-ready-reminder` message (or a push `data` object). */
export function parseReadyReminderMessage(
  data: unknown
): OrderReadyReminderPayload | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const orderId = str(d.orderId);
  if (!orderId) return null;
  const count = Math.floor(Number(d.itemCount));
  const kind = Number(d.reminderKind);
  const pickupAt = str(d.pickupAt);
  return {
    orderId,
    orderNumber: str(d.orderNumber),
    itemName: str(d.itemName),
    itemCount: Number.isFinite(count) && count > 0 ? count : 0,
    pickupAt: pickupAt && !Number.isNaN(Date.parse(pickupAt)) ? pickupAt : null,
    reminderKind: kind === 15 || kind === 30 ? kind : null,
    delegate: str(d.url).startsWith('/delegate/'),
  };
}
