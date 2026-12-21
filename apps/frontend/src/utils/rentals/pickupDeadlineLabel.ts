import { clockTime } from './reserveSummary';
import { dayEndDeadline } from './reserveSummary';

/** Booking pickup deadline when the server stamped one; otherwise the end of the pickup day. */
export function pickupDeadlineLabel(
  deadlineIso: string | null | undefined,
  language: string,
  zone?: string | null
): string {
  if (deadlineIso) return clockTime(deadlineIso, language, zone, zone ?? 'UTC');
  return dayEndDeadline(language, zone);
}
