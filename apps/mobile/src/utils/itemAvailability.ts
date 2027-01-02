const HOURS_24_MS = 24 * 60 * 60 * 1000;

/**
 * Returns true when the merchant confirmed availability today (within the last 24 hours).
 */
export function isAvailabilityConfirmedToday(
  confirmedAt: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!confirmedAt) return false;
  const ts = Date.parse(confirmedAt);
  if (!Number.isFinite(ts)) return false;
  const diff = now.getTime() - ts;
  return diff >= 0 && diff <= HOURS_24_MS;
}

/**
 * Formats a real shop average response time (in minutes) into a short EN/FR string.
 * Returns null when the shop has no real response history (never invents a number).
 */
export function formatShopResponseTime(
  minutes: number | null | undefined,
  lang: string = 'en'
): string | null {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) {
    return null;
  }
  const isFr = lang.toLowerCase().startsWith('fr');
  if (minutes < 60) {
    const rounded = Math.max(5, Math.round(minutes / 5) * 5);
    return isFr
      ? `Cette boutique répond généralement en moins de ${rounded} min.`
      : `This shop usually answers within ${rounded} min.`;
  }
  const hours = Math.max(1, Math.round(minutes / 60));
  if (isFr) {
    return hours === 1
      ? 'Cette boutique répond généralement en moins d’1 heure.'
      : `Cette boutique répond généralement en moins de ${hours} heures.`;
  }
  return hours === 1
    ? 'This shop usually answers within 1 hour.'
    : `This shop usually answers within ${hours} hours.`;
}

const HINT_URL_RE = /(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|\b[a-z0-9-]+\.(?:com|net|org|cm|ga|cd|ca|fr)\b)/i;
const HINT_EMAIL_RE = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/;
const HINT_PHONE_RE = /(?:\+|\b00)?\d[\d\s().-]{6,16}\d\b/;

/**
 * Lightweight client-side hint so users see an inline reminder before sending
 * a phone number, email, or external link. Authoritative masking runs server-side.
 */
export function containsContactInfoHint(text: string): boolean {
  if (!text.trim()) return false;
  if (HINT_EMAIL_RE.test(text) || HINT_URL_RE.test(text)) return true;
  const phoneMatch = text.match(HINT_PHONE_RE);
  if (!phoneMatch) return false;
  const digits = phoneMatch[0].replace(/\D/g, '').length;
  if (digits < 7) return false;
  const after = text.slice((phoneMatch.index ?? 0) + phoneMatch[0].length);
  if (/^\s*(?:xaf|xof|fcfa|cfa|cdf|usd|cad|eur)\b/i.test(after)) return false;
  return true;
}
