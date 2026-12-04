/**
 * Accepting orders is one switch for the whole business (the backend keeps it on
 * the business, not per location), so every location shows the same state.
 */
export type OrdersAvailability =
  | { kind: 'accepting' }
  | { kind: 'paused_until'; until: Date }
  | { kind: 'paused' };

export function ordersAvailabilityState(
  input: { accepting_orders?: boolean | null; paused_until?: string | null } | null | undefined,
  now: number = Date.now()
): OrdersAvailability {
  if (!input || input.accepting_orders !== false) return { kind: 'accepting' };
  const until = input.paused_until ? new Date(input.paused_until) : null;
  if (until && !Number.isNaN(until.getTime())) {
    // A pause that has already ended reads as accepting until the next refresh.
    if (until.getTime() <= now) return { kind: 'accepting' };
    return { kind: 'paused_until', until };
  }
  return { kind: 'paused' };
}

/** "18:30" today, or "Sat 18:30" when the pause ends on another day. */
export function formatPauseEnd(until: Date, language: string, now: number = Date.now()): string {
  const locale = language.startsWith('fr') ? 'fr-FR' : 'en-GB';
  const time = until.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const sameDay = new Date(now).toDateString() === until.toDateString();
  if (sameDay) return time;
  const day = until.toLocaleDateString(locale, { weekday: 'short' });
  return `${day} ${time}`;
}
