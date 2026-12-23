import type { FoodAvailabilitySlot } from '../types/food';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function clock(value: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) return value;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

/** Compact weekly windows for merchant copy. */
export function formatFoodSlotsSummary(slots: FoodAvailabilitySlot[]): string {
  return [...slots]
    .sort(
      (a, b) =>
        a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time)
    )
    .map((slot) => {
      const day = DAY_LABELS[slot.day_of_week] ?? '';
      return `${day} ${clock(slot.start_time)}–${clock(slot.end_time)}`;
    })
    .join(', ');
}
