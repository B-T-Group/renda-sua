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
  const iso = '2026-12-08T17:30:00.000Z';
  it('returns a clock time in the given language', () => {
    expect(formatReminderPickupTime(iso, 'en')).toMatch(/\d{1,2}:30/);
    expect(formatReminderPickupTime(iso, 'fr')).toMatch(/\d{1,2}[ h:]+30/);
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
