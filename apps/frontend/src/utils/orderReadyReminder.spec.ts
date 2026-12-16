import {
  classifyReadyReminderStatus,
  formatReminderItemLabel,
  formatReminderPickupTime,
  parseReadyReminderMessage,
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
      expect(classifyReadyReminderStatus(s as string | null | undefined)).toBe(
        'not_ready_to_mark'
      );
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
  it('prefers the order slot start (the business wall clock)', () => {
    expect(formatReminderPickupTime('14:30:00', null, 'en')).toMatch(/2:30\s?PM/i);
    expect(formatReminderPickupTime('08:30:00', null, 'en')).toMatch(/8:30\s?AM/i);
  });

  it('formats French as 8 h 30, 14 h 30, and 8 h on the hour (NBSP around h)', () => {
    expect(formatReminderPickupTime('08:30:00', null, 'fr')).toBe('8\u00a0h\u00a030');
    expect(formatReminderPickupTime('14:30:00', null, 'fr')).toBe('14\u00a0h\u00a030');
    expect(formatReminderPickupTime('08:00:00', null, 'fr')).toBe('8\u00a0h');
  });

  it('falls back to the push instant', () => {
    expect(
      formatReminderPickupTime(null, '2026-12-08T17:30:00.000Z', 'en')
    ).toMatch(/\d{1,2}:30/);
  });

  it('returns null without a usable time', () => {
    expect(formatReminderPickupTime(null, null, 'en')).toBeNull();
    expect(formatReminderPickupTime('soon', 'later', 'en')).toBeNull();
  });
});

describe('readyReminderKey', () => {
  it('is per order and reminder kind', () => {
    expect(readyReminderKey('o1', 30)).not.toBe(readyReminderKey('o1', 15));
    expect(readyReminderKey('o1', null)).toBe('o1:');
  });
});

describe('parseReadyReminderMessage', () => {
  it('parses a service worker message', () => {
    expect(
      parseReadyReminderMessage({
        type: 'order-ready-reminder',
        orderId: 'o1',
        orderNumber: 'ORD-1',
        itemName: ' Jollof Rice ',
        itemCount: '3',
        pickupAt: '2026-12-08T17:30:00.000Z',
        reminderKind: '15',
        url: '/delegate/orders/o1',
      })
    ).toEqual({
      orderId: 'o1',
      orderNumber: 'ORD-1',
      itemName: 'Jollof Rice',
      itemCount: 3,
      pickupAt: '2026-12-08T17:30:00.000Z',
      reminderKind: 15,
      delegate: true,
    });
  });
  it('tolerates a sparse payload and rejects one without an order', () => {
    expect(
      parseReadyReminderMessage({ orderId: 'o1', itemCount: 'many', pickupAt: 'soon', reminderKind: 45 })
    ).toEqual({
      orderId: 'o1',
      orderNumber: '',
      itemName: '',
      itemCount: 0,
      pickupAt: null,
      reminderKind: null,
      delegate: false,
    });
    expect(parseReadyReminderMessage({})).toBeNull();
    expect(parseReadyReminderMessage(null)).toBeNull();
  });
});
