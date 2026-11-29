import { BOOKING_CLOCK, formatZonedTime } from './rentalStartWindow';
import { graceEndIso, pickupDeadlineOf, returnGraceHours, returnGraceState } from './rentalBuffers';
import type { BufferBookingFields } from './rentalBuffers';

type Translate = (key: string, fallback: string, vars?: Record<string, unknown>) => string;

export interface ScheduleBufferLine {
  text: string;
  tone: 'muted' | 'warning' | 'error';
}

const BEFORE_START = new Set(['reserved', 'confirmed']);
const IN_PROGRESS = new Set(['active', 'awaiting_return']);

/**
 * Muted buffer / deadline line under a schedule card's clock: "Pickup by 16:00" before the start,
 * "+ 2h buffer · free at 20:00" otherwise, amber inside the grace and red once past it.
 */
export function scheduleBufferLine(
  row: BufferBookingFields & { status: string },
  input: { now: number; timeZone: string; language: string; t: Translate }
): ScheduleBufferLine | null {
  const clock = (iso: string) => formatZonedTime(iso, BOOKING_CLOCK, input.language, input.timeZone);
  const deadline = pickupDeadlineOf(row);
  if (deadline && BEFORE_START.has(row.status)) {
    return { text: input.t('business.rentals.buffers.pickupBy', 'Pickup by {{time}}', { time: clock(deadline) }), tone: 'muted' };
  }
  const graceEnd = graceEndIso(row);
  const state = IN_PROGRESS.has(row.status) && !row.renter_reported_returned_at ? returnGraceState(row, input.now, input.timeZone) : null;
  if (state === 'overdue') {
    return { text: input.t('business.rentals.buffers.overdue', 'Overdue'), tone: 'error' };
  }
  if (!graceEnd) return null;
  const text = input.t('business.rentals.buffers.freeAt', '+ {{hours}}h buffer · free at {{time}}', {
    hours: returnGraceHours(row),
    time: clock(graceEnd),
  });
  return { text, tone: state === 'grace' ? 'warning' : 'muted' };
}
