import { formatReturnStamp, listReturnChip, renterReturnPhase } from './renterReturnPhase';

const end = '2026-11-12T19:00:00.000Z';
const before = new Date('2026-11-12T18:00:00.000Z');
const after = new Date('2026-11-12T20:00:00.000Z');
const reported = '2026-11-12T18:42:00.000Z';
const day = 24 * 60 * 60 * 1000;

describe('renterReturnPhase', () => {
  it('hides an active rental until the end instant and shows it at that instant', () => {
    expect(renterReturnPhase({ status: 'active', endAt: end, now: new Date(new Date(end).getTime() - 1), timeZone: 'UTC' })).toBe('hidden');
    expect(renterReturnPhase({ status: 'active', endAt: end, now: new Date(end), timeZone: 'UTC' })).toBe('overdue');
    expect(renterReturnPhase({ status: 'active', endAt: 'not-a-date', now: after })).toBe('hidden');
    expect(renterReturnPhase({ status: 'reserved', endAt: end, now: after, timeZone: 'UTC' })).toBe('hidden');
    expect(renterReturnPhase({ status: 'completed', endAt: end, reportedAt: reported, now: after, timeZone: 'UTC' })).toBe('hidden');
  });

  it('shows due before the end on awaiting return, including a bad end', () => {
    expect(renterReturnPhase({ status: 'awaiting_return', endAt: end, now: new Date(new Date(end).getTime() - 1), timeZone: 'UTC' })).toBe('due');
    expect(renterReturnPhase({ status: 'awaiting_return', endAt: end, now: new Date(end), timeZone: 'UTC' })).toBe('overdue');
    expect(renterReturnPhase({ status: 'awaiting_return', endAt: null, now: after })).toBe('due');
    expect(renterReturnPhase({ status: 'awaiting_return', endAt: 'not-a-date', now: after })).toBe('due');
  });

  it('waits until 24 hours and escalates at that instant or when support already stamped it', () => {
    const almost = new Date(new Date(reported).getTime() + day - 1);
    const exact = new Date(new Date(reported).getTime() + day);
    expect(renterReturnPhase({ status: 'awaiting_return', endAt: end, reportedAt: reported, now: almost, timeZone: 'UTC' })).toBe('waiting');
    expect(renterReturnPhase({ status: 'awaiting_return', endAt: end, reportedAt: reported, now: exact, timeZone: 'UTC' })).toBe('escalated');
    expect(renterReturnPhase({
      status: 'active',
      endAt: end,
      reportedAt: reported,
      escalatedAt: reported,
      now: after,
      timeZone: 'UTC',
    })).toBe('escalated');
  });

  it('lists Overdue only before a report and hides the chip once escalated', () => {
    expect(listReturnChip({ status: 'awaiting_return', endAt: end, now: before, timeZone: 'UTC' })).toBeNull();
    expect(listReturnChip({ status: 'active', endAt: end, now: new Date(end), timeZone: 'UTC' })).toBe('overdue');
    expect(listReturnChip({ status: 'active', endAt: end, reportedAt: reported, now: after, timeZone: 'UTC' })).toBe('waiting');
    expect(listReturnChip({
      status: 'awaiting_return',
      endAt: end,
      reportedAt: reported,
      escalatedAt: reported,
      now: after,
      timeZone: 'UTC',
    })).toBeNull();
    expect(listReturnChip({ status: 'completed', endAt: end, now: after, timeZone: 'UTC' })).toBeNull();
  });

  it('formats the report time on the listing clock', () => {
    // 20:40Z is 15:40 in Toronto (EST) and 21:40 in Douala.
    expect(formatReturnStamp('2026-11-26T20:40:00.000Z', 'en', 'America/Toronto')).toBe('26 Nov · 15:40');
    expect(formatReturnStamp('2026-11-26T20:40:00.000Z', 'en', 'Africa/Douala')).toBe('26 Nov · 21:40');
    expect(formatReturnStamp('2026-11-26T20:40:00.000Z', 'en', null)).toBe('26 Nov · 21:40');
    // A stored wall clock reads as typed with 'UTC'.
    expect(formatReturnStamp('2026-11-26T18:00:00.000Z', 'en', 'UTC')).toBe('26 Nov · 18:00');
  });

  it('returns nothing for a stamp that is not a date', () => {
    expect(formatReturnStamp('not-a-date', 'en')).toBe('');
    expect(formatReturnStamp('2026-11-12T19:00:00.000Z', 'en')).toContain('20:00');
  });
});

describe('renterReturnPhase on the listing clock', () => {
  // 15:00 Toronto wall clock stored as UTC components = 20:00Z real.
  const torontoEnd = '2026-11-26T15:00:00.000Z';
  it('is not overdue in Toronto until 3 PM Toronto', () => {
    const at = (iso: string) => renterReturnPhase({ status: 'active', endAt: torontoEnd, now: new Date(iso), timeZone: 'America/Toronto' });
    expect(at('2026-11-26T15:00:00.000Z')).toBe('hidden');
    expect(at('2026-11-26T19:59:00.000Z')).toBe('hidden');
    expect(at('2026-11-26T20:00:00.000Z')).toBe('overdue');
  });

  it('flags a Manila return at 3 PM Manila, not 11 PM', () => {
    const chip = (iso: string) => listReturnChip({ status: 'active', endAt: torontoEnd, now: new Date(iso), timeZone: 'Asia/Manila' });
    expect(chip('2026-11-26T06:59:00.000Z')).toBeNull();
    expect(chip('2026-11-26T07:00:00.000Z')).toBe('overdue');
  });
});
