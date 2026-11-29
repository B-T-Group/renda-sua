import { RentalBufferNoticesService, graceEndAt, pickupDeadlineNotice } from './rental-buffer-notices.service';

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'b1',
  start_at: '2026-11-26T14:00:00.000Z',
  end_at: '2026-11-26T18:00:00.000Z',
  return_due_at: null,
  pickup_deadline_at: '2026-11-26T16:00:00.000Z',
  pickup_window_hours: 2,
  return_buffer_hours: 2,
  client: { user_id: 'client-1' },
  business: { user_id: 'biz-1' },
  rental_location_listing: {
    rental_item: { name: 'Tent' },
    business_location: { address: { country: 'Cameroon' } },
  },
  ...overrides,
});

function setup(rows: unknown[], affected = 1) {
  const hasura = {
    executeQuery: jest.fn().mockResolvedValue({ rental_bookings: rows }),
    executeMutation: jest.fn().mockResolvedValue({ update_rental_bookings: { affected_rows: affected } }),
  };
  const notifications = {
    sendRentalPickupClosingNotice: jest.fn().mockResolvedValue(true),
    sendRentalPastGraceNotice: jest.fn().mockResolvedValue(true),
  };
  const service = new RentalBufferNoticesService(hasura as never, notifications as never);
  return { service, hasura, notifications };
}

describe('RentalBufferNoticesService', () => {
  // 15:40 Douala wall clock (UTC+1) = 14:40Z, 20 min before the 16:00 deadline.
  const closingNow = new Date('2026-11-26T14:40:00.000Z');

  it('stamps then sends the pickup-closing notice to the renter and the business', async () => {
    const { service, hasura, notifications } = setup([row()]);
    await expect(service.sendPickupClosing(closingNow)).resolves.toBe(2);
    expect(hasura.executeMutation.mock.calls[0][1]).toEqual({ id: 'b1', at: closingNow.toISOString() });
    expect(notifications.sendRentalPickupClosingNotice).toHaveBeenCalledWith(
      expect.objectContaining({ persona: 'client', recipientUserId: 'client-1', deadlineAt: row().pickup_deadline_at, timeZone: 'Africa/Douala' })
    );
  });

  it('skips a booking outside the 30-minute lead or already stamped', async () => {
    const early = setup([row()]);
    await expect(early.service.sendPickupClosing(new Date('2026-11-26T14:00:00.000Z'))).resolves.toBe(0);
    expect(early.hasura.executeMutation).not.toHaveBeenCalled();
    const stamped = setup([row()], 0);
    await expect(stamped.service.sendPickupClosing(closingNow)).resolves.toBe(0);
    expect(stamped.notifications.sendRentalPickupClosingNotice).not.toHaveBeenCalled();
  });

  it('sends the past-grace notice once the listing clock passes due + buffer', async () => {
    const { service, notifications } = setup([row({ status: 'awaiting_return' })]);
    // Grace ends 20:00 wall = 19:00Z.
    await expect(service.sendPastGrace(new Date('2026-11-26T18:59:00.000Z'))).resolves.toBe(0);
    await expect(service.sendPastGrace(new Date('2026-11-26T19:00:00.000Z'))).resolves.toBe(2);
    expect(notifications.sendRentalPastGraceNotice).toHaveBeenCalledTimes(2);
  });

  it('one failed recipient does not block the other', async () => {
    const { service, notifications } = setup([row()]);
    notifications.sendRentalPickupClosingNotice.mockRejectedValueOnce(new Error('push down'));
    await expect(service.sendPickupClosing(closingNow)).resolves.toBe(1);
  });

  it('grace end uses return_due_at after an early start', () => {
    expect(graceEndAt(row())?.toISOString()).toBe('2026-11-26T20:00:00.000Z');
    expect(graceEndAt(row({ return_due_at: '2026-11-26T17:00:00.000Z' }))?.toISOString()).toBe('2026-11-26T19:00:00.000Z');
  });

  it('pickup deadline notice only when frozen', () => {
    expect(pickupDeadlineNotice(row())).toEqual({ at: '2026-11-26T16:00:00.000Z', hours: 2, timeZone: 'Africa/Douala' });
    expect(pickupDeadlineNotice(row({ pickup_window_hours: null }))).toBeNull();
  });
});
