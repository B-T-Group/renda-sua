/**
 * "Ready at" copy for cooked-food orders, from `promised_ready_at`.
 * EN reads "1:10 PM"; FR reads "13 h 10" (non-breaking spaces around "h").
 */
const NBSP = '\u00A0';

export type ReadyAtSource = {
  current_status?: string | null;
  promised_ready_at?: string | null;
  estimated_prep_minutes?: number | null;
  pay_after_merchant_confirm?: boolean | null;
  payment_status?: string | null;
  is_cooked_food_pickup?: boolean | null;
  eat_in?: boolean | null;
};

const BEFORE_READY = new Set(['confirmed', 'preparing']);

/** Local wall-clock time: "1:10 PM" (EN) / "13 h 10" (FR). */
export function formatClockTime(iso: string, locale: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const h = date.getHours();
  const mm = String(date.getMinutes()).padStart(2, '0');
  if ((locale || '').toLowerCase().startsWith('fr')) {
    return `${h}${NBSP}h${NBSP}${mm}`;
  }
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mm}${NBSP}${h < 12 ? 'AM' : 'PM'}`;
}

export type ReadyAtCopy =
  | { kind: 'at'; time: string }
  | { kind: 'after_payment'; minutes: number };

/**
 * What to tell the customer about when the food is ready, or null.
 * Only while the kitchen has it (confirmed / preparing) on cooked food.
 */
export function readyAtCopy(order: ReadyAtSource | null | undefined, locale: string): ReadyAtCopy | null {
  if (!order) return null;
  if (order.is_cooked_food_pickup !== true && order.eat_in !== true) return null;
  if (!BEFORE_READY.has(order.current_status ?? '')) return null;
  if (order.promised_ready_at) {
    const time = formatClockTime(order.promised_ready_at, locale);
    if (time) return { kind: 'at', time };
  }
  const unpaid =
    order.pay_after_merchant_confirm === true &&
    order.payment_status !== 'paid' &&
    order.payment_status !== 'authorized';
  const minutes = order.estimated_prep_minutes ?? 0;
  if (unpaid && minutes > 0) return { kind: 'after_payment', minutes };
  return null;
}
