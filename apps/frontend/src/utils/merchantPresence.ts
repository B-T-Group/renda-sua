/** Coarse seller activity computed by the server. Clients never see a timestamp. */
export type MerchantPresenceState = 'online' | 'recent' | 'offline';
export type MerchantPresenceUnit = 'now' | 'minutes' | 'hours' | 'yesterday' | 'days';

export interface MerchantPresence {
  state: MerchantPresenceState;
  last_active: { unit: MerchantPresenceUnit; value: number | null };
}

/** Store surfaces show every state; item pages only online and recent. */
export type MerchantPresenceSurface = 'store' | 'item';

export const PRESENCE_TICK_MS = 60_000;
const STALE_AFTER_MIN = 30;

const COPY = {
  online: 'Seller online',
  minutes: 'Seller active {{count}} min ago',
  offlineMinutes: 'Last active {{count}} min ago',
  offlineHour: 'Last active 1 hour ago',
  offlineHours: 'Last active {{count}} hours ago',
  yesterday: 'Last active yesterday',
  days: 'Last active {{count}} days ago',
  section: 'Seller activity',
  delayNote: 'This store hasn’t been active recently. Confirming your order may take longer.',
  settingTitle: 'Show my activity to customers',
  settingHelp: 'Customers may see roughly when you were last active. This doesn’t change whether you accept orders.',
  settingError: 'Couldn’t save this setting. Please try again.',
};

export type MerchantPresenceCopyKey = keyof typeof COPY;
export interface PresenceCopy {
  key: string;
  fallback: string;
  options: { count?: number };
}

export function presenceCopy(key: MerchantPresenceCopyKey, count?: number): PresenceCopy {
  return { key: `merchantPresence.${key}`, fallback: COPY[key], options: count === undefined ? {} : { count } };
}

const make = (
  state: MerchantPresenceState,
  unit: MerchantPresenceUnit,
  value: number | null = null
): MerchantPresence => ({ state, last_active: { unit, value } });

/** Missing fields and unknown shapes mean nothing to show. */
export function parsePresence(raw: unknown): MerchantPresence | null {
  if (!raw || typeof raw !== 'object') return null;
  const { state, last_active: last } = raw as Partial<MerchantPresence>;
  if (!last || typeof last !== 'object') return null;
  const { unit, value } = last;
  const n = typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.floor(value) : null;
  if (state === 'online') return unit === 'now' ? make('online', 'now') : null;
  if (state === 'recent') return unit === 'minutes' && n ? make('recent', 'minutes', n) : null;
  if (state !== 'offline') return null;
  if (unit === 'yesterday') return make('offline', 'yesterday');
  if ((unit === 'minutes' || unit === 'hours' || unit === 'days') && n) return make('offline', unit, n);
  return null;
}

const receivedAt = new WeakMap<object, number>();

/** Remembers when a response object was first seen, so every view of it ages together. */
export function presenceElapsedMs(raw: object, now: number = Date.now()): number {
  let at = receivedAt.get(raw);
  if (at === undefined) {
    at = now;
    receivedAt.set(raw, at);
  }
  return Math.max(0, now - at);
}

/** Ages a bucket locally while the page stays open. Only moves down; no polling. */
export function agePresence(p: MerchantPresence, elapsedMs: number): MerchantPresence | null {
  const elapsed = Math.floor(Math.max(0, elapsedMs) / PRESENCE_TICK_MS);
  if (elapsed >= STALE_AFTER_MIN) return null;
  if (elapsed === 0) return p;
  const { unit, value } = p.last_active;
  if (unit === 'hours') return make('offline', 'hours', Math.min(23, Math.floor(((value ?? 1) * 60 + elapsed) / 60)));
  if (unit !== 'now' && unit !== 'minutes') return p;
  const minutes = (value ?? 0) + elapsed;
  if (p.state === 'online' && minutes < 5) return p;
  if (minutes < 30) return make('recent', 'minutes', Math.floor(minutes / 5) * 5);
  if (minutes < 60) return make('offline', 'minutes', Math.floor(minutes / 15) * 15);
  return make('offline', 'hours', 1);
}

export function visiblePresence(
  raw: unknown,
  surface: MerchantPresenceSurface,
  now: number = Date.now()
): MerchantPresence | null {
  const parsed = parsePresence(raw);
  if (!parsed) return null;
  const aged = agePresence(parsed, presenceElapsedMs(raw as object, now));
  if (!aged || (surface === 'item' && aged.state === 'offline')) return null;
  return aged;
}

export function presenceLabel(p: MerchantPresence): PresenceCopy {
  const { unit, value } = p.last_active;
  const n = value ?? 0;
  if (p.state === 'online') return presenceCopy('online');
  if (p.state === 'recent') return presenceCopy('minutes', n);
  if (unit === 'minutes') return presenceCopy('offlineMinutes', n);
  if (unit === 'hours') return n === 1 ? presenceCopy('offlineHour') : presenceCopy('offlineHours', n);
  if (unit === 'yesterday') return presenceCopy('yesterday');
  return presenceCopy('days', n);
}

/** Independent of `presence`, which is null after 7 days of inactivity. */
export function mayDelayConfirmation(source: { may_delay_confirmation?: boolean | null } | null | undefined): boolean {
  return source?.may_delay_confirmation === true;
}

export interface CheckoutPresenceGroup {
  business_name?: string | null;
  may_delay_confirmation?: boolean | null;
}

/** Groups that need the note. The store is named only when the cart has several. */
export function checkoutDelayNotes(
  groups: CheckoutPresenceGroup[] | null | undefined
): Array<{ storeName: string | null }> {
  const list = groups ?? [];
  return list
    .filter((g) => mayDelayConfirmation(g))
    .map((g) => ({ storeName: list.length > 1 ? g.business_name?.trim() || null : null }));
}
