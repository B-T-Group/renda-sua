import { describe, expect, it } from 'vitest';
import {
  classifyReadyReminderStatus,
  formatReminderItemLabel,
  formatReminderPickupTime,
  readyReminderKey,
} from './orderReadyReminder';

describe('classifyReadyReminderStatus', () => {
  it.each(['confirmed', 'preparing'])('%s can be marked ready', (s) => {
    expect(classifyReadyReminderStatus(s)).toBe('actionable');
  });
  it.each(['ready_for_pickup', 'picked_up', 'in_transit', 'delivered', 'complete'])(
    '%s is already ready',
    (s) => {
      expect(classifyReadyReminderStatus(s)).toBe('already_ready');
    }
  );
  it.each(['cancelled', 'failed', 'refunded'])('%s is closed', (s) => {
    expect(classifyReadyReminderStatus(s)).toBe('closed');
  });
  it.each(['pending', '', null, undefined, 'something_new'])(
    '%s cannot be marked ready yet',
    (s) => {
      expect(classifyReadyReminderStatus(s)).toBe('not_ready_to_mark');
    }
  );
});

describe('formatReminderItemLabel', () => {
  it('matches the push body: name, then +N for extra lines', () => {
    expect(formatReminderItemLabel('Jollof Rice', 1)).toBe('Jollof Rice');
    expect(formatReminderItemLabel('Jollof Rice', 3)).toBe('Jollof Rice +2');
    expect(formatReminderItemLabel('  ', 3)).toBe('');
  });
  it('truncates a long name to 40 characters with an ellipsis', () => {
    const label = formatReminderItemLabel('A'.repeat(60), 1);
    expect(label).toHaveLength(40);
    expect(label.endsWith('…')).toBe(true);
  });
});

describe('formatReminderPickupTime', () => {
  const at = (h: number, m: number) => new Date(2026, 11, 8, h, m).toISOString();

  it('keeps English as a 12-hour clock', () => {
    expect(formatReminderPickupTime(at(8, 30), 'en')).toMatch(/8:30\s?AM/i);
    expect(formatReminderPickupTime(at(14, 30), 'en')).toMatch(/2:30\s?PM/i);
  });

  it('formats French as 8 h 30, 14 h 30, and 8 h on the hour (NBSP around h)', () => {
    expect(formatReminderPickupTime(at(8, 30), 'fr')).toBe('8\u00a0h\u00a030');
    expect(formatReminderPickupTime(at(14, 30), 'fr')).toBe('14\u00a0h\u00a030');
    expect(formatReminderPickupTime(at(8, 0), 'fr')).toBe('8\u00a0h');
  });

  it('returns null without a usable instant', () => {
    expect(formatReminderPickupTime(null, 'en')).toBeNull();
    expect(formatReminderPickupTime('soon', 'en')).toBeNull();
  });
});

describe('readyReminderKey', () => {
  it('is per order and reminder kind', () => {
    expect(readyReminderKey('o1', 30)).not.toBe(readyReminderKey('o1', 15));
    expect(readyReminderKey('o1', null)).toBe('o1:');
  });
});
