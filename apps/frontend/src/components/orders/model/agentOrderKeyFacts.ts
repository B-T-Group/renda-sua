import { deliverByDeadlineAt, formatUrgencyClock, pickupDeadlineAt } from './deliveryDeadlines';
import type { OrderLike } from './types';

/**
 * The three facts an agent needs at a glance on the order detail screen:
 * the order number, when to pick up, and when to deliver.
 *
 * Rules (one place, so the screen never shows them twice):
 * - Before pickup: "Pick up by" and "Deliver by" are both live deadlines.
 * - After pickup: "Pick up by" turns into a done line ("Picked up") so the
 *   row does not move and no stale countdown is shown; "Deliver by" stays live.
 * - At the doorstep / delivered: both rows are done lines.
 * - Cancelled, failed, refunds, disputes: only the order number is shown.
 */

export type KeyFactTone = 'neutral' | 'soon' | 'late' | 'done';

export interface KeyFactRow {
  id: 'pickup' | 'deliver';
  label: string;
  /** Local date/time of the deadline, or null for a done line. */
  value: string | null;
  /** Relative hint, e.g. "in 45 min" or "Late by 12 min". */
  hint: string | null;
  /** Extra line under the value, e.g. the delivery slot. */
  detail: string | null;
  tone: KeyFactTone;
}

export interface AgentOrderKeyFacts {
  orderNumber: string;
  rows: KeyFactRow[];
}

type Translate = (key: string, defaultValue: string, options?: Record<string, unknown>) => string;

const BEFORE_PICKUP = new Set([
  'pending',
  'pending_payment',
  'confirmed',
  'preparing',
  'ready_for_pickup',
  'assigned_to_agent',
]);
const ON_THE_WAY = new Set(['picked_up', 'in_transit', 'out_for_delivery']);
const DELIVERED = new Set([
  'awaiting_client_confirmation',
  'pending_auto_complete',
  'delivered',
  'complete',
]);

/** Delivered / at the doorstep: the key facts show the delivery as done. */
export function isDeliveredStatus(status: string): boolean {
  return DELIVERED.has(status);
}

/** A deadline closer than this is shown in the warning tone. */
export const DUE_SOON_MS = 30 * 60_000;

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function dayOffset(now: Date, days: number): Date {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  return d;
}

/** "2:30 PM" today, "Tomorrow, 9:00 AM", or "Tue 1 Dec, 9:00 AM". */
export function formatDeadlineWhen(
  deadlineAt: string,
  now: Date,
  locale: string | undefined,
  t: Translate
): string {
  const date = new Date(deadlineAt);
  const time = formatUrgencyClock(deadlineAt, locale);
  if (sameDay(date, now)) return time;
  if (sameDay(date, dayOffset(now, 1))) {
    return t('orders.delivery.keyFacts.tomorrowAt', 'Tomorrow, {{time}}', { time });
  }
  if (sameDay(date, dayOffset(now, -1))) {
    return t('orders.delivery.keyFacts.yesterdayAt', 'Yesterday, {{time}}', { time });
  }
  const isFrench = (locale ?? 'en').toLowerCase().startsWith('fr');
  const day = date.toLocaleDateString(isFrench ? 'fr-FR' : locale || 'en', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return t('orders.delivery.keyFacts.dayAt', '{{day}}, {{time}}', { day, time });
}

function formatDuration(ms: number, t: Translate): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) {
    return t('orders.delivery.keyFacts.minutes', '{{mins}} min', { mins: minutes });
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return t('orders.delivery.keyFacts.hours', '{{hours}} h', { hours });
  return t('orders.delivery.keyFacts.hoursMinutes', '{{hours}} h {{mins}} min', { hours, mins });
}

function liveRow(
  id: KeyFactRow['id'],
  label: string,
  deadlineAt: string,
  now: Date,
  locale: string | undefined,
  t: Translate,
  detail: string | null
): KeyFactRow {
  const left = new Date(deadlineAt).getTime() - now.getTime();
  let hint: string | null = null;
  let tone: KeyFactTone = 'neutral';
  if (left <= 0) {
    hint = t('orders.delivery.keyFacts.late', 'Late by {{duration}}', {
      duration: formatDuration(-left, t),
    });
    tone = 'late';
  } else if (left < 24 * 60 * 60_000) {
    hint = t('orders.delivery.keyFacts.in', 'in {{duration}}', { duration: formatDuration(left, t) });
    tone = left <= DUE_SOON_MS ? 'soon' : 'neutral';
  }
  return {
    id,
    label,
    value: formatDeadlineWhen(deadlineAt, now, locale, t),
    hint,
    detail,
    tone,
  };
}

function doneRow(id: KeyFactRow['id'], label: string): KeyFactRow {
  return { id, label, value: null, hint: null, detail: null, tone: 'done' };
}

function selectedWindow(order: OrderLike) {
  const windows = order.delivery_time_windows ?? [];
  const linked = order.delivery_time_window_id
    ? windows.find((w) => w.id === order.delivery_time_window_id)
    : null;
  return linked ?? windows.find((w) => w.is_selected || w.is_confirmed) ?? windows[0] ?? null;
}

function clockOf(ymd: string | null | undefined, hhmm: string, locale: string | undefined): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!match) return hhmm;
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? '');
  const date = day
    ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), Number(match[1]), Number(match[2]))
    : new Date(2000, 0, 1, Number(match[1]), Number(match[2]));
  return formatUrgencyClock(date.toISOString(), locale);
}

/** "Slot 10:00 AM – 12:00 PM" for scheduled deliveries; the date is already in the value. */
function slotDetail(order: OrderLike, locale: string | undefined, t: Translate): string | null {
  if (order.fulfillment_timing === 'asap') return null;
  const w = selectedWindow(order);
  if (!w) return null;
  const start = w.start_time || w.time_slot_start || '';
  const end = w.end_time || w.time_slot_end || '';
  if (!start || !end || start.includes('T') || end.includes('T')) return null;
  const date = w.window_date || w.preferred_date;
  return t('orders.delivery.keyFacts.slot', 'Slot {{start}} – {{end}}', {
    start: clockOf(date, start, locale),
    end: clockOf(date, end, locale),
  });
}

function deliverRow(
  order: OrderLike,
  now: Date,
  locale: string | undefined,
  t: Translate
): KeyFactRow | null {
  const label = t('orders.delivery.keyFacts.deliverBy', 'Deliver by');
  const deadline = deliverByDeadlineAt(order);
  if (deadline) return liveRow('deliver', label, deadline, now, locale, t, slotDetail(order, locale, t));
  if (order.fulfillment_timing === 'asap') {
    return {
      id: 'deliver',
      label,
      value: t('orders.delivery.keyFacts.asap', 'As soon as possible'),
      hint: null,
      detail: null,
      tone: 'neutral',
    };
  }
  return null;
}

export function buildAgentOrderKeyFacts(
  order: OrderLike,
  now: Date,
  locale: string | undefined,
  t: Translate
): AgentOrderKeyFacts {
  const status = order.current_status;
  const rows: KeyFactRow[] = [];
  if (BEFORE_PICKUP.has(status)) {
    const pickup = pickupDeadlineAt(order);
    if (pickup) {
      rows.push(
        liveRow('pickup', t('orders.delivery.keyFacts.pickupBy', 'Pick up by'), pickup, now, locale, t, null)
      );
    }
    const deliver = deliverRow(order, now, locale, t);
    if (deliver) rows.push(deliver);
  } else if (ON_THE_WAY.has(status)) {
    rows.push(doneRow('pickup', t('orders.delivery.keyFacts.pickedUp', 'Picked up')));
    const deliver = deliverRow(order, now, locale, t);
    if (deliver) rows.push(deliver);
  } else if (DELIVERED.has(status)) {
    rows.push(doneRow('pickup', t('orders.delivery.keyFacts.pickedUp', 'Picked up')));
    const delivered = doneRow('deliver', t('orders.delivery.keyFacts.delivered', 'Delivered'));
    const at = order.actual_delivery_time;
    if (at && !Number.isNaN(new Date(at).getTime())) {
      delivered.value = formatDeadlineWhen(at, now, locale, t);
    }
    rows.push(delivered);
  }
  return { orderNumber: order.order_number, rows };
}
