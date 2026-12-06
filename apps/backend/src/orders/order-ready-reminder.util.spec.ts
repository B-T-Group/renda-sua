import {
  isReadyReminderEligible,
  planReadyReminder,
} from './order-ready-reminder.util';

const PICKUP = new Date('2026-12-10T15:00:00Z');
const minutesBefore = (m: number) => new Date(PICKUP.getTime() - m * 60_000);
const secondsBefore = (s: number) => new Date(PICKUP.getTime() - s * 1000);

describe('planReadyReminder', () => {
  it('sends nothing more than 30 minutes before pickup', () => {
    expect(planReadyReminder(minutesBefore(45), PICKUP)).toEqual({ send: null, skip: [] });
    expect(planReadyReminder(secondsBefore(30 * 60 + 1), PICKUP)).toEqual({ send: null, skip: [] });
  });

  it('sends the 30 from 30 minutes out until 15 minutes out', () => {
    expect(planReadyReminder(minutesBefore(30), PICKUP)).toEqual({ send: 30, skip: [] });
    expect(planReadyReminder(minutesBefore(20), PICKUP)).toEqual({ send: 30, skip: [] });
    expect(planReadyReminder(secondsBefore(15 * 60 + 1), PICKUP)).toEqual({ send: 30, skip: [] });
  });

  it('sends the 15 from 15 minutes out and skips a 30 that was missed', () => {
    expect(planReadyReminder(minutesBefore(15), PICKUP)).toEqual({ send: 15, skip: [30] });
    expect(planReadyReminder(minutesBefore(5), PICKUP)).toEqual({ send: 15, skip: [30] });
    expect(planReadyReminder(secondsBefore(1), PICKUP)).toEqual({ send: 15, skip: [30] });
  });

  it('sends nothing at or after the pickup time', () => {
    expect(planReadyReminder(PICKUP, PICKUP)).toEqual({ send: null, skip: [] });
    expect(planReadyReminder(new Date(PICKUP.getTime() + 60_000), PICKUP)).toEqual({ send: null, skip: [] });
  });

  it('sends nothing for an invalid instant', () => {
    expect(planReadyReminder(minutesBefore(10), new Date('nope'))).toEqual({ send: null, skip: [] });
  });
});

describe('isReadyReminderEligible', () => {
  const base = {
    current_status: 'confirmed',
    fulfillment_timing: 'scheduled',
    fulfillment_method: 'pickup',
  };

  it('accepts confirmed and preparing scheduled pickup and delivery orders', () => {
    expect(isReadyReminderEligible(base)).toBe(true);
    expect(isReadyReminderEligible({ ...base, current_status: 'preparing' })).toBe(true);
    expect(isReadyReminderEligible({ ...base, fulfillment_method: 'delivery' })).toBe(true);
  });

  it.each(['pending', 'ready_for_pickup', 'assigned_to_agent', 'picked_up', 'cancelled', 'complete'])(
    'rejects an order in %s',
    (status) => {
      expect(isReadyReminderEligible({ ...base, current_status: status })).toBe(false);
    }
  );

  it('rejects ASAP orders (they keep the existing prompt / auto-ready)', () => {
    expect(isReadyReminderEligible({ ...base, fulfillment_timing: 'asap' })).toBe(false);
    expect(isReadyReminderEligible({ ...base, fulfillment_timing: null })).toBe(false);
  });

  it('rejects shipping and rental', () => {
    expect(isReadyReminderEligible({ ...base, fulfillment_method: 'shipping' })).toBe(false);
    expect(isReadyReminderEligible({ ...base, fulfillment_method: 'rental' })).toBe(false);
    expect(isReadyReminderEligible({ ...base, fulfillment_method: null })).toBe(false);
  });

  it('holds a pay-after order until the client has paid', () => {
    const payAfter = { ...base, pay_after_merchant_confirm: true };
    expect(isReadyReminderEligible({ ...payAfter, payment_status: 'pending' })).toBe(false);
    expect(isReadyReminderEligible({ ...payAfter, payment_status: null })).toBe(false);
    expect(isReadyReminderEligible({ ...payAfter, payment_status: 'paid' })).toBe(true);
    expect(isReadyReminderEligible({ ...payAfter, payment_status: 'authorized' })).toBe(true);
  });

  it('does not gate a normal order on payment status', () => {
    expect(isReadyReminderEligible({ ...base, pay_after_merchant_confirm: false, payment_status: 'pending' })).toBe(true);
  });
});
