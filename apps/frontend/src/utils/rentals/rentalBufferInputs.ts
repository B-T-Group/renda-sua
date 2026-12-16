/**
 * Typed hours for a pickup window (min 1) or return grace (min 0), max 24.
 * Empty → null (inherit the next level); anything else invalid → undefined.
 */
export function parseBufferHours(raw: string, min: number): number | null | undefined {
  const text = raw.trim();
  if (!text) return null;
  const hours = Number(text);
  if (!Number.isInteger(hours) || hours < min || hours > 24) return undefined;
  return hours;
}

export function bufferHoursText(hours: number | null | undefined): string {
  return hours == null ? '' : String(hours);
}
