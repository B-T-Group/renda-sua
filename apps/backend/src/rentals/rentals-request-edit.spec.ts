import { HttpException } from '@nestjs/common';
import * as Q from './rentals-queries';
import { RentalsService } from './rentals.service';
import { commissionOffStub } from '../rental-commission/rental-commission.test-util';
import {
  RespondRentalRequestStatusDto,
  UnavailableRentalReasonCode,
} from './dto/respond-rental-request.dto';

/** Far enough ahead that a 24-hour contract still ends before the rental starts. */
function openWindow() {
  const start = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  start.setUTCMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const next = new Date(start.getTime() + 2 * 24 * 60 * 60 * 1000);
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    day: start.toISOString().slice(0, 10),
    nextStart: end.toISOString(),
    nextEnd: next.toISOString(),
    nextDay: end.toISOString().slice(0, 10),
  };
}

const OPEN_WINDOW = openWindow();
const OPEN = OPEN_WINDOW.start;
const OPEN_END = OPEN_WINDOW.end;

function pendingRequest(overrides: Record<string, unknown> = {}) {
  return {
    id: 'request-1',
    client_id: 'client-1',
    status: 'pending',
    edit_version: 1,
    units_requested: 1,
    client_request_note: 'For a site in Bastos.',
    rental_selection_windows: [
      { billing: 'all_day', calendar_date: OPEN_WINDOW.day, start_at: OPEN, end_at: OPEN_END },
    ],
    rental_location_listing_id: 'listing-1',
    rental_location_listing: {
      id: 'listing-1',
      units_available: 1,
      base_price_per_day: 380,
      rental_item: { business_id: 'biz-1', name: 'Scaffold', business: { user_id: 'biz-user', name: 'Blue' } },
    },
    client: { id: 'client-1', user_id: 'client-user' },
    ...overrides,
  };
}

function codeOf(error: unknown): string | undefined {
  return (error as HttpException).getResponse?.() &&
    ((error as HttpException).getResponse() as { code?: string }).code;
}

describe('RentalsService rental request edits', () => {
  function serviceWith(
    request: Record<string, unknown>,
    flag = true,
    configs?: Array<{ boolean_value: boolean | null; country_code: string | null }>
  ) {
    const executeMutation = jest.fn();
    const notify = jest.fn();
    const service = Object.create(RentalsService.prototype) as RentalsService & {
      hasuraUserService: { getUser: jest.Mock };
      hasuraSystemService: { executeQuery: jest.Mock; executeMutation: jest.Mock };
      notificationsService: { sendBusinessRentalRequestUpdated: jest.Mock };
      validateRentalRequestWindowsPlan: jest.Mock;
      computePricingSnapshotForRequest: jest.Mock;
      assertSnapshotCurrency: jest.Mock;
      assertCapacityForRequestWindows: jest.Mock;
      insertProposedBookingRow: jest.Mock;
      deleteBooking: jest.Mock;
      emailClientRentalRequestAccepted: jest.Mock;
    };
    (service as any).commission = commissionOffStub();
    service.hasuraUserService = {
      getUser: jest.fn().mockResolvedValue({
        id: 'client-user',
        active_persona: 'client',
        client: { id: 'client-1' },
        first_name: 'Jean',
        last_name: 'K.',
      }),
    };
    service.hasuraSystemService = {
      executeMutation,
      executeQuery: jest.fn(async (query: string) => {
        if (query.includes('GetModifyRequestFlag')) {
          return {
            application_configurations: configs ?? [{ boolean_value: flag, country_code: null }],
          };
        }
        return { rental_requests_by_pk: request };
      }),
    };
    service.notificationsService = { sendBusinessRentalRequestUpdated: notify };
    service.validateRentalRequestWindowsPlan = jest.fn();
    return { service, executeMutation, notify };
  }

  const nextWindows = {
    expectedVersion: 1,
    unitsRequested: 1,
    clientRequestNote: 'For a site in Bastos.',
    windows: [
      {
        billing: 'all_day' as const,
        calendarDate: OPEN_WINDOW.day,
        requestedStartAt: OPEN,
        requestedEndAt: OPEN_END,
      },
      {
        billing: 'all_day' as const,
        calendarDate: OPEN_WINDOW.nextDay,
        requestedStartAt: OPEN_WINDOW.nextStart,
        requestedEndAt: OPEN_WINDOW.nextEnd,
      },
    ],
  };

  it('returns 404 and does not write when the flag is off', async () => {
    const { service, executeMutation } = serviceWith(pendingRequest(), false);
    await expect(service.modifyRentalRequest('request-1', nextWindows)).rejects.toMatchObject({
      status: 404,
    });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('rejects a save after the business already accepted', async () => {
    const { service, executeMutation } = serviceWith(pendingRequest({ status: 'available' }));
    await expect(service.modifyRentalRequest('request-1', nextWindows)).rejects.toMatchObject({
      status: 409,
    });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('rejects a stale version and a start inside the 2 hour window before any write', async () => {
    const stale = serviceWith(pendingRequest({ edit_version: 4 }));
    await expect(stale.service.modifyRentalRequest('request-1', nextWindows)).rejects.toMatchObject({
      status: 409,
    });
    expect(stale.executeMutation).not.toHaveBeenCalled();

    const soon = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const closed = serviceWith(
      pendingRequest({
        rental_selection_windows: [
          { billing: 'hourly', start_at: soon, end_at: new Date(Date.now() + 90 * 60 * 1000).toISOString() },
        ],
      })
    );
    await expect(closed.service.modifyRentalRequest('request-1', nextWindows)).rejects.toMatchObject({
      status: 409,
    });
    expect(closed.executeMutation).not.toHaveBeenCalled();
  });

  it('does not write when availability validation fails', async () => {
    const { service, executeMutation } = serviceWith(pendingRequest());
    service.validateRentalRequestWindowsPlan.mockRejectedValue(
      new HttpException('Not available for these dates', 409)
    );
    await expect(service.modifyRentalRequest('request-1', nextWindows)).rejects.toBeInstanceOf(HttpException);
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('maps a SQL stale-version failure after the pre-check', async () => {
    const { service, executeMutation, notify } = serviceWith(pendingRequest());
    executeMutation.mockRejectedValue(new Error('rental_request_stale_version'));
    try {
      await service.modifyRentalRequest('request-1', nextWindows);
      throw new Error('expected rejection');
    } catch (error) {
      expect(codeOf(error)).toBe('RENTAL_REQUEST_STALE_VERSION');
    }
    expect(notify).not.toHaveBeenCalled();
  });

  it('stores the edit and notifies the business when the save commits', async () => {
    const { service, executeMutation, notify } = serviceWith(pendingRequest());
    executeMutation.mockResolvedValue({
      apply_rental_request_edit: [{ version: 2, quoted_total: '1140.00' }],
    });
    const saved = await service.modifyRentalRequest('request-1', nextWindows);
    expect(executeMutation).toHaveBeenCalledWith(
      Q.APPLY_RENTAL_REQUEST_EDIT,
      expect.objectContaining({ requestId: 'request-1', expectedVersion: 1, units: 1 })
    );
    expect(saved).toEqual({ success: true, requestId: 'request-1', editVersion: 2, quotedTotal: 1140 });
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ businessUserId: 'biz-user', requestId: 'request-1' })
    );
  });

  it('returns 403 for another client or a non-client persona and does not write', async () => {
    const other = serviceWith(pendingRequest({ client_id: 'other-client' }));
    try {
      await other.service.modifyRentalRequest('request-1', nextWindows);
      throw new Error('expected rejection');
    } catch (error) {
      expect(codeOf(error)).toBe('RENTAL_REQUEST_FORBIDDEN');
      expect(error).toMatchObject({ status: 403 });
    }
    expect(other.executeMutation).not.toHaveBeenCalled();

    const business = serviceWith(pendingRequest());
    business.service.hasuraUserService.getUser.mockResolvedValue({
      id: 'biz-user',
      active_persona: 'business',
      business: { id: 'biz-1' },
    });
    await expect(business.service.modifyRentalRequest('request-1', nextWindows)).rejects.toMatchObject({
      status: 403,
      message: 'Only clients can modify rental requests',
    });
    expect(business.executeMutation).not.toHaveBeenCalled();
  });

  it('keeps a notes-only edit on the stored windows and stores a blank note as null', async () => {
    const { service, executeMutation, notify } = serviceWith(pendingRequest());
    executeMutation.mockResolvedValue({
      apply_rental_request_edit: [{ version: 2, quoted_total: '380.00' }],
    });
    const saved = await service.modifyRentalRequest('request-1', {
      expectedVersion: 1,
      clientRequestNote: '   ',
    });
    expect(executeMutation).toHaveBeenCalledWith(
      Q.APPLY_RENTAL_REQUEST_EDIT,
      expect.objectContaining({
        note: null,
        units: 1,
        windows: [
          {
            billing: 'all_day',
            calendar_date: OPEN_WINDOW.day,
            start_at: OPEN,
            end_at: OPEN_END,
          },
        ],
        changeSummary: expect.objectContaining({ fields: ['notes'], notes: { changed: true } }),
      })
    );
    expect(saved.quotedTotal).toBe(380);
    expect(notify).toHaveBeenCalled();
  });

  it('rejects a notes-only edit when the request has no stored windows', async () => {
    const { service, executeMutation } = serviceWith(pendingRequest({ rental_selection_windows: [] }));
    await expect(
      service.modifyRentalRequest('request-1', { expectedVersion: 1, clientRequestNote: 'Updated' })
    ).rejects.toMatchObject({
      status: 400,
      message: 'requestedStartAt and requestedEndAt are required when windows are omitted',
    });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('closes the edit when the replacement starts inside 2 hours even if the saved start does not', async () => {
    const soon = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const later = new Date(Date.now() + 90 * 60 * 1000).toISOString();
    const { service, executeMutation } = serviceWith(pendingRequest());
    try {
      await service.modifyRentalRequest('request-1', {
        expectedVersion: 1,
        windows: [{ requestedStartAt: soon, requestedEndAt: later }],
      });
      throw new Error('expected rejection');
    } catch (error) {
      expect(codeOf(error)).toBe('RENTAL_REQUEST_WINDOW_CLOSED');
    }
    expect(service.validateRentalRequestWindowsPlan).not.toHaveBeenCalled();
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('treats a missing edit version as 1 and ignores a country-only flag', async () => {
    const missing = serviceWith(pendingRequest({ edit_version: null }));
    missing.executeMutation.mockResolvedValue({
      apply_rental_request_edit: [{ version: 2, quoted_total: null }],
    });
    await expect(missing.service.modifyRentalRequest('request-1', nextWindows)).resolves.toMatchObject({
      editVersion: 2,
      quotedTotal: null,
    });

    const countryOnly = serviceWith(pendingRequest(), false, [
      { boolean_value: true, country_code: 'CM' },
    ]);
    await expect(countryOnly.service.modifyRentalRequest('request-1', nextWindows)).rejects.toMatchObject({
      status: 404,
    });
    expect(countryOnly.executeMutation).not.toHaveBeenCalled();

    const globalOn = serviceWith(pendingRequest({ edit_version: 4 }), false, [
      { boolean_value: true, country_code: null },
      { boolean_value: false, country_code: 'CM' },
    ]);
    await expect(globalOn.service.modifyRentalRequest('request-1', nextWindows)).rejects.toMatchObject({
      status: 409,
    });
    expect(codeOf(await globalOn.service.modifyRentalRequest('request-1', nextWindows).catch((error) => error))).toBe(
      'RENTAL_REQUEST_STALE_VERSION'
    );
  });

  it.each([
    ['rental_request_not_pending', 409, 'RENTAL_REQUEST_ALREADY_ACCEPTED'],
    ['rental_request_forbidden', 403, 'RENTAL_REQUEST_FORBIDDEN'],
    ['rental_request_window_closed', 409, 'RENTAL_REQUEST_WINDOW_CLOSED'],
    ['rental_request_unavailable', 409, 'RENTAL_REQUEST_UNAVAILABLE'],
  ])('maps SQL %s to %s %s and does not notify', async (sqlError, status, code) => {
    const { service, executeMutation, notify } = serviceWith(pendingRequest());
    executeMutation.mockRejectedValue(new Error(sqlError));
    try {
      await service.modifyRentalRequest('request-1', nextWindows);
      throw new Error('expected rejection');
    } catch (error) {
      expect(error).toMatchObject({ status });
      expect(codeOf(error)).toBe(code);
    }
    expect(executeMutation).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it('returns a conflict and skips the notice when the edit function returns no row or an unknown error', async () => {
    const empty = serviceWith(pendingRequest());
    empty.executeMutation.mockResolvedValue({ apply_rental_request_edit: [] });
    await expect(empty.service.modifyRentalRequest('request-1', nextWindows)).rejects.toMatchObject({
      status: 409,
      message: 'Could not save changes',
    });
    expect(empty.notify).not.toHaveBeenCalled();

    const unknown = serviceWith(pendingRequest());
    unknown.executeMutation.mockRejectedValue(new Error('connection reset'));
    await expect(unknown.service.modifyRentalRequest('request-1', nextWindows)).rejects.toMatchObject({
      status: 409,
      message: 'Could not save changes',
    });
    expect(unknown.notify).not.toHaveBeenCalled();
  });

  it('saves the edit without a notice when the listing has no business user', async () => {
    const request = pendingRequest();
    request.rental_location_listing.rental_item.business = { name: 'Blue' };
    const { service, executeMutation, notify } = serviceWith(request);
    executeMutation.mockResolvedValue({
      apply_rental_request_edit: [{ version: 2, quoted_total: 760 }],
    });
    await expect(service.modifyRentalRequest('request-1', nextWindows)).resolves.toMatchObject({
      success: true,
      quotedTotal: 760,
    });
    expect(notify).not.toHaveBeenCalled();
  });

  const PRICE_ERROR = new Error(
    'rental_request_price_confirm_required {"total":1140,"currency":"XAF","previousTotal":760}'
  );

  it('returns 409 and does not notify when a higher price is not confirmed', async () => {
    const { service, executeMutation, notify } = serviceWith(pendingRequest({ quoted_total: '760' }));
    executeMutation.mockRejectedValue(PRICE_ERROR);
    try {
      await service.modifyRentalRequest('request-1', nextWindows);
      throw new Error('expected rejection');
    } catch (error) {
      expect(codeOf(error)).toBe('PRICE_CONFIRM_REQUIRED');
      expect((error as HttpException).getStatus()).toBe(409);
      expect((error as HttpException).getResponse()).toMatchObject({
        quote: { total: 1140, currency: 'XAF', previousTotal: 760 },
      });
    }
    expect(executeMutation).toHaveBeenCalledTimes(1);
    expect(executeMutation).toHaveBeenCalledWith(
      Q.APPLY_RENTAL_REQUEST_EDIT,
      expect.objectContaining({ confirmedAmount: null, confirmedCurrency: null })
    );
    expect(notify).not.toHaveBeenCalled();
  });

  it('returns 409 when the confirmed amount is not the new total', async () => {
    const { service, executeMutation, notify } = serviceWith(pendingRequest({ quoted_total: '760' }));
    executeMutation.mockRejectedValue(PRICE_ERROR);
    await expect(
      service.modifyRentalRequest('request-1', { ...nextWindows, confirmedTotal: { amount: 1000, currency: 'XAF' } })
    ).rejects.toMatchObject({ status: 409 });
    expect(executeMutation).toHaveBeenCalledWith(
      Q.APPLY_RENTAL_REQUEST_EDIT,
      expect.objectContaining({ confirmedAmount: 1000, confirmedCurrency: 'XAF' })
    );
    expect(notify).not.toHaveBeenCalled();
  });

  it('saves a higher price the renter confirmed', async () => {
    const { service, executeMutation, notify } = serviceWith(pendingRequest({ quoted_total: '760' }));
    executeMutation.mockResolvedValue({
      apply_rental_request_edit: [{ version: 2, quoted_total: '1140.00' }],
    });
    const saved = await service.modifyRentalRequest('request-1', {
      ...nextWindows,
      confirmedTotal: { amount: 1140, currency: 'XAF' },
    });
    expect(executeMutation).toHaveBeenCalledWith(
      Q.APPLY_RENTAL_REQUEST_EDIT,
      expect.objectContaining({ confirmedAmount: 1140, confirmedCurrency: 'XAF' })
    );
    expect(saved).toEqual({ success: true, requestId: 'request-1', editVersion: 2, quotedTotal: 1140 });
    expect(notify).toHaveBeenCalled();
  });

  it('saves a lower price without a confirm', async () => {
    const { service, executeMutation } = serviceWith(pendingRequest({ quoted_total: '1140' }));
    executeMutation.mockResolvedValue({
      apply_rental_request_edit: [{ version: 2, quoted_total: '760.00' }],
    });
    const saved = await service.modifyRentalRequest('request-1', nextWindows);
    expect(executeMutation).toHaveBeenCalledWith(
      Q.APPLY_RENTAL_REQUEST_EDIT,
      expect.objectContaining({ confirmedAmount: null, confirmedCurrency: null })
    );
    expect(saved.quotedTotal).toBe(760);
  });
});

describe('RentalsService.respondToRentalRequest version gate', () => {
  function responder(
    request: Record<string, unknown>,
    flag = false,
    conflict: Record<string, unknown> = {},
    dashboard = false
  ) {
    const executeMutation = jest.fn().mockResolvedValue({
      update_rental_requests: { affected_rows: 1 },
      update_rental_requests_by_pk: { id: 'request-1', status: 'available' },
    });
    let fetches = 0;
    const service = Object.create(RentalsService.prototype) as any;
    service.commission = commissionOffStub();
    service.hasuraUserService = {
      getUser: jest.fn().mockResolvedValue({
        id: 'biz-user',
        active_persona: 'business',
        business: { id: 'biz-1' },
      }),
    };
    service.hasuraSystemService = {
      executeMutation,
      executeQuery: jest.fn(async (query: string) => {
        if (query.includes('GetModifyRequestFlag') || query.includes('DashboardRequestsFlag')) {
          const on = query.includes('DashboardRequestsFlag') ? dashboard : flag;
          return { application_configurations: [{ boolean_value: on, country_code: null }] };
        }
        fetches += 1;
        return {
          rental_requests_by_pk: fetches > 1 ? { ...request, edit_version: 9, ...conflict } : request,
        };
      }),
    };
    service.computePricingSnapshotForRequest = jest.fn().mockReturnValue({
      version: 4,
      currency: 'XAF',
      total: 760,
      lines: [],
      computedAt: OPEN,
      unitsBooked: 1,
      securityDeposit: 0,
    });
    service.assertSnapshotCurrency = jest.fn();
    service.assertCapacityForRequestWindows = jest.fn();
    service.insertProposedBookingRow = jest.fn().mockResolvedValue({
      insert_rental_bookings_one: { id: 'booking-1', booking_number: 'RB-1' },
    });
    service.deleteBooking = jest.fn();
    service.emailClientRentalRequestAccepted = jest.fn();
    service.emailClientRentalRequestRejected = jest.fn();
    return { service, executeMutation };
  }

  function acceptWatchingCeiling() {
    const { service } = responder(pendingRequest(), true, {}, true);
    const seen = { ceilingCalls: 0 };
    const inner = service.hasuraSystemService.executeQuery.getMockImplementation();
    service.hasuraSystemService.executeQuery.mockImplementation(async (query: string, vars?: unknown) => {
      if (String(query).includes('rentals_total_override_max')) {
        seen.ceilingCalls += 1;
        throw new Error('ceiling down');
      }
      return inner(query, vars);
    });
    return { service, seen };
  }

  const accept = {
    status: RespondRentalRequestStatusDto.available,
    contractExpiryHours: 24,
  };

  it('rejects a stale version before inserting a booking', async () => {
    const { service } = responder(pendingRequest());
    await expect(
      service.respondToRentalRequest('request-1', { ...accept, expectedVersion: 8 })
    ).rejects.toMatchObject({ status: 409 });
    expect(service.insertProposedBookingRow).not.toHaveBeenCalled();
  });

  it('deletes the booking and rejects when the compare-and-set loses', async () => {
    const { service, executeMutation } = responder(pendingRequest());
    executeMutation.mockResolvedValue({ update_rental_requests: { affected_rows: 0 } });
    try {
      await service.respondToRentalRequest('request-1', { ...accept, expectedVersion: 1 });
      throw new Error('expected rejection');
    } catch (error) {
      expect(codeOf(error)).toBe('RENTAL_REQUEST_STALE_VERSION');
    }
    expect(service.deleteBooking).toHaveBeenCalledWith('booking-1');
  });

  describe('commission at accept', () => {
    const quote = {
      rate: { rateBps: 1500, source: 'default', ruleId: 'r1', campaignCode: null },
      commissionAmount: 114,
      merchantPayoutAmount: 646,
    };

    it('freezes the quote on the new booking after it is inserted', async () => {
      const { service } = responder(pendingRequest());
      service.commission.quote = jest.fn().mockResolvedValue(quote);
      await service.respondToRentalRequest('request-1', { ...accept, expectedVersion: 1, acknowledgedCommissionRateBps: 1500 });
      expect(service.commission.freeze).toHaveBeenCalledWith('booking-1', quote);
    });

    it('stops with COMMISSION_RATE_CHANGED before inserting anything', async () => {
      const { service } = responder(pendingRequest());
      service.commission.quote = jest.fn().mockResolvedValue(quote);
      service.commission.assertAcknowledged = jest.fn(() => {
        throw new HttpException({ code: 'COMMISSION_RATE_CHANGED' }, 409);
      });
      await expect(
        service.respondToRentalRequest('request-1', { ...accept, expectedVersion: 1, acknowledgedCommissionRateBps: 1000 })
      ).rejects.toMatchObject({ status: 409 });
      expect(service.insertProposedBookingRow).not.toHaveBeenCalled();
      expect(service.commission.freeze).not.toHaveBeenCalled();
    });

    it('removes the booking when the freeze fails', async () => {
      const { service } = responder(pendingRequest());
      service.commission.quote = jest.fn().mockResolvedValue(quote);
      service.commission.freeze = jest.fn().mockRejectedValue(new Error('hasura down'));
      await expect(service.respondToRentalRequest('request-1', { ...accept, expectedVersion: 1 })).rejects.toBeDefined();
      expect(service.deleteBooking).toHaveBeenCalledWith('booking-1');
    });
  });

  it('requires a version while the flag is on', async () => {
    const { service } = responder(pendingRequest(), true);
    try {
      await service.respondToRentalRequest('request-1', accept);
      throw new Error('expected rejection');
    } catch (error) {
      expect(codeOf(error)).toBe('RENTAL_REQUEST_VERSION_REQUIRED');
    }
    expect(service.insertProposedBookingRow).not.toHaveBeenCalled();
  });

  it('M1 compare-and-sets status even when the client sends no version', async () => {
    const { service, executeMutation } = responder(pendingRequest(), false);
    await service.respondToRentalRequest('request-1', accept);
    expect(executeMutation).toHaveBeenCalledWith(Q.UPDATE_RENTAL_REQUEST_RESPOND, expect.any(Object));
    expect(Q.UPDATE_RENTAL_REQUEST_RESPOND).toContain('status: { _eq: pending }');
    expect(Q.UPDATE_RENTAL_REQUEST_RESPOND).toContain('price_change_seen_at: null');
    expect(Q.UPDATE_RENTAL_REQUEST_RESPOND_CAS).toContain('price_change_seen_at: null');
  });

  it('M1 returns 409 when an auto-decline already won and no version was sent', async () => {
    const { service, executeMutation } = responder(pendingRequest(), false, { status: 'unavailable' });
    executeMutation.mockResolvedValue({ update_rental_requests: { affected_rows: 0 } });
    await expect(service.respondToRentalRequest('request-1', accept)).rejects.toMatchObject({ status: 409 });
  });

  it('rejects a stale decline before any write', async () => {
    const { service, executeMutation } = responder(pendingRequest());
    await expect(
      service.respondToRentalRequest('request-1', {
        status: RespondRentalRequestStatusDto.unavailable,
        unavailableReasonCode: UnavailableRentalReasonCode.fully_booked,
        expectedVersion: 8,
      })
    ).rejects.toMatchObject({ status: 409 });
    expect(executeMutation).not.toHaveBeenCalled();
    expect(service.emailClientRentalRequestRejected).not.toHaveBeenCalled();
  });

  it('reports an accepted request when the compare-and-set loses and deletes the booking just inserted', async () => {
    const { service, executeMutation } = responder(pendingRequest(), false, { status: 'available' });
    executeMutation.mockResolvedValue({ update_rental_requests: { affected_rows: 0 } });
    try {
      await service.respondToRentalRequest('request-1', { ...accept, expectedVersion: 1 });
      throw new Error('expected rejection');
    } catch (error) {
      expect(codeOf(error)).toBe('RENTAL_REQUEST_ALREADY_ACCEPTED');
    }
    expect(service.deleteBooking).toHaveBeenCalledWith('booking-1');
    expect(service.emailClientRentalRequestAccepted).not.toHaveBeenCalled();
  });

  it('does not release a hold when a still-pending request is declined', async () => {
    const { service, executeMutation } = responder(pendingRequest());
    service.releaseLinkedDeclineHold = jest.fn();
    executeMutation.mockResolvedValue({ update_rental_requests: { affected_rows: 1 } });
    await service.respondToRentalRequest('request-1', {
      status: RespondRentalRequestStatusDto.unavailable,
      unavailableReasonCode: UnavailableRentalReasonCode.fully_booked,
      expectedVersion: 1,
    });
    expect(service.releaseLinkedDeclineHold).not.toHaveBeenCalled();
    expect(service.emailClientRentalRequestRejected).toHaveBeenCalled();
  });

  it('ends the contract at the start when the rental is under an hour away', async () => {
    // No country falls back to Africa/Douala (UTC+1): the stored wall clock is one hour
    // ahead of the real start, and the contract ends at the real start instant.
    const realStart = Date.now() + 20 * 60 * 1000;
    const start = new Date(realStart + 60 * 60 * 1000).toISOString();
    const { service } = responder(pendingRequest({
      requested_start_at: start,
      rental_selection_windows: [{ billing: 'all_day', calendar_date: '2026-11-18', start_at: start, end_at: start }],
    }));
    await service.respondToRentalRequest('request-1', { ...accept, expectedVersion: 1 });
    expect(service.insertProposedBookingRow).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      new Date(realStart).toISOString()
    );
  });

  it('rejects a contract longer than 48 hours', async () => {
    const { service } = responder(pendingRequest());
    await expect(
      service.respondToRentalRequest('request-1', { ...accept, contractExpiryHours: 49, expectedVersion: 1 })
    ).rejects.toMatchObject({ status: 400 });
    expect(service.insertProposedBookingRow).not.toHaveBeenCalled();
  });

  it('reports an accepted request on a lost decline without deleting a booking', async () => {
    const { service, executeMutation } = responder(pendingRequest(), false, { status: 'available' });
    executeMutation.mockResolvedValue({ update_rental_requests: { affected_rows: 0 } });
    try {
      await service.respondToRentalRequest('request-1', {
        status: RespondRentalRequestStatusDto.unavailable,
        unavailableReasonCode: UnavailableRentalReasonCode.dates_not_available,
        expectedVersion: 1,
      });
      throw new Error('expected rejection');
    } catch (error) {
      expect(codeOf(error)).toBe('RENTAL_REQUEST_ALREADY_ACCEPTED');
    }
    expect(executeMutation).toHaveBeenCalledWith(Q.UPDATE_RENTAL_REQUEST_RESPOND_CAS, expect.any(Object));
    expect(service.deleteBooking).not.toHaveBeenCalled();
    expect(service.emailClientRentalRequestRejected).not.toHaveBeenCalled();
  });

  it('H2 charges the server quote and ignores the client snapshot total', async () => {
    const { service, executeMutation } = responder(pendingRequest({ units_requested: 2, quoted_total: 15000 }));
    service.computePricingSnapshotForRequest.mockReturnValue({
      version: 4,
      currency: 'XAF',
      total: 15000,
      lines: [],
      computedAt: OPEN,
      unitsBooked: 2,
      securityDeposit: 0,
    });
    await service.respondToRentalRequest('request-1', {
      ...accept,
      rentalPricingSnapshot: { version: 3, currency: 'XAF', total: 7500, lines: [], computedAt: OPEN },
    });
    const persisted = executeMutation.mock.calls.find((call) => String(call[0]).includes('status: { _eq: pending }'));
    expect(persisted?.[1].snapshot.total).toBe(15000);
  });

  it('H2 accepts a positive total override only when both flags are on', async () => {
    const on = responder(pendingRequest(), true, {}, true);
    on.service.computePricingSnapshotForRequest.mockReturnValue({
      version: 4, currency: 'XAF', total: 15000, lines: [{ kind: 'hourly', subtotal: 15000 }],
      computedAt: OPEN, unitsBooked: 2, securityDeposit: 0,
    });
    await on.service.respondToRentalRequest('request-1', { ...accept, expectedVersion: 1, totalOverride: 12000 });
    const persisted = on.executeMutation.mock.calls.find((call) => String(call[0]).includes('edit_version'));
    expect(persisted?.[1].snapshot.total).toBe(12000);

    const off = responder(pendingRequest(), false, {}, false);
    await expect(
      off.service.respondToRentalRequest('request-1', { ...accept, totalOverride: 12000 })
    ).rejects.toMatchObject({ status: 400 });
    const zero = responder(pendingRequest(), true, {}, true);
    await expect(
      zero.service.respondToRentalRequest('request-1', { ...accept, expectedVersion: 1, totalOverride: 0 })
    ).rejects.toMatchObject({ status: 400 });
  });

  it('N23 loads the ceiling only for an override above the quote', async () => {
    const plain = acceptWatchingCeiling();
    await plain.service.respondToRentalRequest('request-1', { ...accept, expectedVersion: 1 });
    expect(plain.seen.ceilingCalls).toBe(0);
    const discount = acceptWatchingCeiling();
    await discount.service.respondToRentalRequest('request-1', { ...accept, expectedVersion: 1, totalOverride: 500 });
    expect(discount.seen.ceilingCalls).toBe(0);
    const raised = acceptWatchingCeiling();
    const failed = raised.service.respondToRentalRequest('request-1', {
      ...accept,
      expectedVersion: 1,
      totalOverride: 5000,
    });
    await expect(failed).rejects.toBeInstanceOf(HttpException);
    await expect(failed).rejects.toMatchObject({
      status: 400,
      response: 'The currency limit could not be loaded. Try again.',
    });
    expect(raised.seen.ceilingCalls).toBe(1);
  });

  it('L3 returns 409 expired when accept is after respond_by and the flag is on', async () => {
    const { service } = responder(
      pendingRequest({ created_at: '2026-11-01T00:00:00.000Z' }),
      false,
      {},
      true
    );
    await expect(service.respondToRentalRequest('request-1', accept)).rejects.toMatchObject({ status: 409 });
    expect(service.insertProposedBookingRow).not.toHaveBeenCalled();
  });
});
