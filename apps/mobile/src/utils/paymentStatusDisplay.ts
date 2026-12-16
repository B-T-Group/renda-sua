/**
 * Buyer-facing payment pill: one label and one tone per payment status, so the
 * same money state never reads "completed" on one order and "Paid" on another.
 */
export type PaymentPillTone = 'success' | 'info' | 'warning' | 'error' | 'neutral';

/** Provider and legacy synonyms collapse onto the statuses we label. */
const ALIASES: Record<string, string> = {
  completed: 'paid',
  complete: 'paid',
  captured: 'paid',
  succeeded: 'paid',
  success: 'paid',
};

export function normalizePaymentStatus(status?: string | null): string | null {
  const s = (status ?? '').trim().toLowerCase();
  if (!s) return null;
  return ALIASES[s] ?? s;
}

export function paymentPillTone(status?: string | null): PaymentPillTone {
  const s = normalizePaymentStatus(status);
  if (!s) return 'neutral';
  if (s === 'paid') return 'success';
  if (s === 'authorized' || s === 'capture_pending' || s === 'refunded' || s === 'partially_refunded') {
    return 'info';
  }
  if (s === 'failed') return 'error';
  if (s === 'cancelled') return 'neutral';
  return 'warning';
}

function humanize(s: string): string {
  const words = s.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function paymentPillLabel(
  status: string | null | undefined,
  t: (key: string, defaultValue: string) => string
): string {
  const s = normalizePaymentStatus(status);
  if (!s) return '—';
  return t(`common.paymentStatus.${s}`, humanize(s));
}
