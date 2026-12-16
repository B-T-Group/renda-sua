import { SupportService } from './support.service';

const USER_ID = 'user-1';
const ORDER_ID = 'order-1';
const BOOKING_ID = 'booking-1';

const insertedTicket = {
  id: 'ticket-1',
  order_id: ORDER_ID,
  rental_booking_id: null,
  user_id: USER_ID,
  type: 'question',
  status: 'open',
  subject: 'Help',
  description: null,
  created_at: '2026-12-02T00:00:00.000Z',
  updated_at: '2026-12-02T00:00:00.000Z',
  resolved_at: null,
  resolved_by: null,
};

function buildService() {
  const executeQuery = jest.fn();
  const executeMutation = jest.fn().mockResolvedValue({
    insert_support_tickets_one: insertedTicket,
    update_support_tickets_by_pk: { ...insertedTicket, status: 'resolved' },
  });
  const service = new SupportService({
    executeQuery,
    executeMutation,
  } as never);
  return { service, executeQuery, executeMutation };
}

function queryNames(executeQuery: jest.Mock): string[] {
  return executeQuery.mock.calls.map((call) => String(call[0]));
}

function bookingRow(clientUserId: string | null, businessUserId: string | null) {
  return {
    rental_bookings_by_pk: {
      id: BOOKING_ID,
      client: clientUserId ? { user_id: clientUserId } : null,
      business: businessUserId ? { user_id: businessUserId } : null,
    },
  };
}

describe('SupportService.createTicket', () => {
  const base = { type: 'question' as const, subject: 'Help' };

  it('trims an order id and does not look up a blank booking', async () => {
    const { service, executeQuery, executeMutation } = buildService();
    executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('UserExists')) return { users_by_pk: { id: USER_ID } };
      if (query.includes('OrderExists')) return { orders_by_pk: { id: ORDER_ID } };
      return {};
    });

    await service.createTicket(USER_ID, {
      ...base,
      orderId: ` ${ORDER_ID} `,
      rentalBookingId: '   ',
    });

    expect(queryNames(executeQuery).some((q) => q.includes('RentalBookingAccess'))).toBe(
      false
    );
    expect(executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('InsertSupportTicket'),
      {
        object: expect.objectContaining({
          order_id: ORDER_ID,
          rental_booking_id: null,
          user_id: USER_ID,
          description: null,
        }),
      }
    );
  });

  it.each([
    ['renter', USER_ID, 'other-biz'],
    ['business', 'other-client', USER_ID],
  ])('lets the %s open a booking ticket', async (_label, clientId, businessId) => {
    const { service, executeQuery, executeMutation } = buildService();
    executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('UserExists')) return { users_by_pk: { id: USER_ID } };
      if (query.includes('RentalBookingAccess')) return bookingRow(clientId, businessId);
      return {};
    });

    await service.createTicket(USER_ID, {
      ...base,
      rentalBookingId: ` ${BOOKING_ID} `,
    });

    expect(executeMutation.mock.calls[0][1].object).toEqual(
      expect.objectContaining({
        order_id: null,
        rental_booking_id: BOOKING_ID,
      })
    );
    expect(queryNames(executeQuery).some((q) => q.includes('OrderExists'))).toBe(false);
  });

  it('refuses a stranger and a missing booking before insert', async () => {
    const { service, executeQuery, executeMutation } = buildService();
    executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('UserExists')) return { users_by_pk: { id: USER_ID } };
      return bookingRow('other-client', 'other-biz');
    });

    await expect(
      service.createTicket(USER_ID, { ...base, rentalBookingId: BOOKING_ID })
    ).rejects.toMatchObject({ status: 403, message: 'Forbidden' });

    executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('UserExists')) return { users_by_pk: { id: USER_ID } };
      return { rental_bookings_by_pk: null };
    });
    await expect(
      service.createTicket(USER_ID, { ...base, rentalBookingId: BOOKING_ID })
    ).rejects.toMatchObject({ status: 404, message: 'Rental booking not found' });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('refuses a missing order and a missing user before insert', async () => {
    const { service, executeQuery, executeMutation } = buildService();
    executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('UserExists')) return { users_by_pk: { id: USER_ID } };
      return { orders_by_pk: null };
    });

    await expect(
      service.createTicket(USER_ID, { ...base, orderId: ORDER_ID })
    ).rejects.toMatchObject({ status: 404, message: 'Order not found' });

    executeQuery.mockResolvedValue({ users_by_pk: null });
    await expect(
      service.createTicket(USER_ID, { ...base, orderId: ORDER_ID })
    ).rejects.toMatchObject({ status: 404, message: 'User not found' });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('refuses both links and neither link before any lookup', async () => {
    const { service, executeQuery, executeMutation } = buildService();
    executeQuery.mockResolvedValue({ users_by_pk: { id: USER_ID } });

    await expect(
      service.createTicket(USER_ID, {
        ...base,
        orderId: ORDER_ID,
        rentalBookingId: BOOKING_ID,
      })
    ).rejects.toMatchObject({
      status: 400,
      message: 'Provide either orderId or rentalBookingId',
    });
    await expect(service.createTicket(USER_ID, base)).rejects.toMatchObject({
      status: 400,
      message: 'orderId or rentalBookingId is required',
    });
    await expect(
      service.createTicket(USER_ID, { ...base, orderId: '  ', rentalBookingId: '' })
    ).rejects.toMatchObject({ status: 400 });

    expect(queryNames(executeQuery).every((q) => q.includes('UserExists'))).toBe(true);
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('returns 500 when the insert comes back empty', async () => {
    const { service, executeQuery, executeMutation } = buildService();
    executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('UserExists')) return { users_by_pk: { id: USER_ID } };
      return { orders_by_pk: { id: ORDER_ID } };
    });
    executeMutation.mockResolvedValue({ insert_support_tickets_one: null });

    await expect(
      service.createTicket(USER_ID, { ...base, orderId: ORDER_ID })
    ).rejects.toMatchObject({ status: 500, message: 'Failed to create ticket' });
  });
});

describe('SupportService.getMyTickets', () => {
  it('returns an empty list for an unknown user without loading tickets', async () => {
    const { service, executeQuery } = buildService();
    executeQuery.mockResolvedValue({ users_by_pk: null });

    await expect(service.getMyTickets(USER_ID)).resolves.toEqual([]);
    expect(queryNames(executeQuery)).toEqual([expect.stringContaining('UserExists')]);
  });

  it('returns the booking number with the ticket', async () => {
    const { service, executeQuery } = buildService();
    const ticket = {
      ...insertedTicket,
      order_id: null,
      rental_booking_id: BOOKING_ID,
      rental_booking: { booking_number: 'RB-9' },
    };
    executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('UserExists')) return { users_by_pk: { id: USER_ID } };
      return { support_tickets: [ticket] };
    });

    await expect(service.getMyTickets(USER_ID)).resolves.toEqual([ticket]);
  });
});

describe('SupportService.updateTicketStatus', () => {
  it('records resolved_by only when that user exists', async () => {
    const { service, executeQuery, executeMutation } = buildService();
    executeQuery.mockResolvedValue({ users_by_pk: { id: 'admin-1' } });

    await service.updateTicketStatus('ticket-1', 'resolved', 'admin-1');
    const resolvedSet = executeMutation.mock.calls[0][1].set;
    expect(resolvedSet.status).toBe('resolved');
    expect(resolvedSet.resolved_by).toBe('admin-1');
    expect(resolvedSet.resolved_at).toEqual(expect.any(String));

    executeQuery.mockResolvedValue({ users_by_pk: null });
    await service.updateTicketStatus('ticket-1', 'resolved', 'missing');
    const skipped = executeMutation.mock.calls[1][1].set;
    expect(skipped.resolved_by).toBeUndefined();
    expect(skipped.resolved_at).toEqual(expect.any(String));
  });

  it('does not stamp resolution fields for a non-resolved status', async () => {
    const { service, executeQuery, executeMutation } = buildService();

    await service.updateTicketStatus('ticket-1', 'in_review', 'admin-1');

    expect(executeQuery).not.toHaveBeenCalled();
    expect(executeMutation.mock.calls[0][1].set).toEqual({
      status: 'in_review',
      updated_at: expect.any(String),
    });
  });

  it('returns 404 when the update writes no row', async () => {
    const { service, executeMutation } = buildService();
    executeMutation.mockResolvedValue({ update_support_tickets_by_pk: null });

    await expect(service.updateTicketStatus('ticket-1', 'open')).rejects.toMatchObject({
      status: 404,
      message: 'Ticket not found or update failed',
    });
  });
});
