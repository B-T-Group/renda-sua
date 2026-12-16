import { Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { NotificationsService } from '../notifications/notifications.service';
import { rentalNoticeZone, type RentalPickupDeadlineNotice } from '../notifications/rental-push.messages';
import { bookingHourlyRate, lateFeesApply, returnGraceEndMs } from './rental-buffers.policy';
import { resolveItemCountry } from '../mobile-payments/item-country.util';
import { bookingReturnDueAt } from './return-due';
import { listingZoneFor, pickupClosingSoon, wallClockReached } from './simple-start/simple-start.policy';
import { WALL_CLOCK_MAX_SKEW_MS } from './wall-clock';

export const PICKUP_CLOSING_LEAD_MS = 30 * 60 * 1000;

type Persona = 'client' | 'business';
type StampColumn = 'pickup_closing_notified_at' | 'grace_ended_notified_at';

export interface BufferNoticeRow {
  id: string;
  start_at?: string | null;
  end_at: string;
  return_due_at?: string | null;
  pickup_deadline_at?: string | null;
  return_buffer_hours?: number | null;
  rental_pricing_snapshot?: unknown;
  client?: { user_id?: string | null } | null;
  business?: { user_id?: string | null } | null;
  rental_location_listing?: {
    base_price_per_hour?: number | string | null;
    rental_item?: { name?: string | null } | null;
    business_location?: { address?: { country?: string | null } | null } | null;
  } | null;
}

/** Pickup-closing and return-grace-ended notices for bookings with a frozen pickup deadline. */
@Injectable()
export class RentalBufferNoticesService {
  private readonly logger = new Logger(RentalBufferNoticesService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly notifications: NotificationsService
  ) {}

  /** Reserved or confirmed, not started, within 30 min of the frozen pickup deadline. */
  async sendPickupClosing(now = new Date()): Promise<number> {
    const res = await this.hasura.executeQuery<{ rental_bookings: BufferNoticeRow[] }>(LIST_PICKUP_CLOSING, {
      from: new Date(now.getTime() - WALL_CLOCK_MAX_SKEW_MS).toISOString(),
      until: new Date(now.getTime() + WALL_CLOCK_MAX_SKEW_MS + PICKUP_CLOSING_LEAD_MS).toISOString(),
    });
    let sent = 0;
    for (const row of res.rental_bookings ?? []) {
      sent += await this.safely(row.id, () => this.pickupClosingOne(row, now));
    }
    return sent;
  }

  /** Started, not reported returned, and past due + frozen return buffer. */
  async sendPastGrace(now = new Date()): Promise<number> {
    const res = await this.hasura.executeQuery<{ rental_bookings: BufferNoticeRow[] }>(LIST_PAST_GRACE, {
      now: new Date(now.getTime() + WALL_CLOCK_MAX_SKEW_MS).toISOString(),
    });
    let sent = 0;
    for (const row of res.rental_bookings ?? []) {
      sent += await this.safely(row.id, () => this.pastGraceOne(row, now));
    }
    return sent;
  }

  private async pickupClosingOne(row: BufferNoticeRow, now: Date): Promise<number> {
    const deadline = row.pickup_deadline_at ? new Date(row.pickup_deadline_at) : null;
    if (!pickupClosingSoon(deadline, now, rowZone(row), PICKUP_CLOSING_LEAD_MS)) return 0;
    if (!(await this.stamp(row.id, 'pickup_closing_notified_at', now))) return 0;
    return this.notifyBoth(row, (persona, userId) =>
      this.notifications.sendRentalPickupClosingNotice({
        ...this.noticeBase(row, persona, userId),
        deadlineAt: row.pickup_deadline_at as string,
      })
    );
  }

  private async pastGraceOne(row: BufferNoticeRow, now: Date): Promise<number> {
    const graceEnd = graceEndAt(row);
    if (!graceEnd || !wallClockReached(graceEnd, now, rowZone(row))) return 0;
    if (!(await this.stamp(row.id, 'grace_ended_notified_at', now))) return 0;
    return this.notifyBoth(row, (persona, userId) =>
      this.notifications.sendRentalPastGraceNotice(this.noticeBase(row, persona, userId))
    );
  }

  private noticeBase(row: BufferNoticeRow, persona: Persona, recipientUserId: string) {
    return {
      recipientUserId,
      persona,
      bookingId: row.id,
      rentalItemName: row.rental_location_listing?.rental_item?.name ?? 'Rental',
      timeZone: rentalNoticeZone(resolveItemCountry(rowCountry(row))),
      lateFees: lateFeesApply(bookingHourlyRate(row)),
    };
  }

  private async notifyBoth(
    row: BufferNoticeRow,
    send: (persona: Persona, userId: string) => Promise<boolean>
  ): Promise<number> {
    let sent = 0;
    const targets: Array<[Persona, string | null | undefined]> = [
      ['client', row.client?.user_id],
      ['business', row.business?.user_id],
    ];
    for (const [persona, userId] of targets) {
      if (userId && (await this.safely(row.id, async () => Number(await send(persona, userId))))) sent += 1;
    }
    return sent;
  }

  /** Mark first, so a notification failure cannot cause repeated sends. */
  private async stamp(id: string, column: StampColumn, now: Date): Promise<boolean> {
    const res = await this.hasura.executeMutation<{ update_rental_bookings: { affected_rows: number } | null }>(
      column === 'pickup_closing_notified_at' ? STAMP_PICKUP_CLOSING : STAMP_GRACE_ENDED,
      { id, at: now.toISOString() }
    );
    return (res.update_rental_bookings?.affected_rows ?? 0) > 0;
  }

  private async safely(id: string, run: () => Promise<number>): Promise<number> {
    try {
      return await run();
    } catch (error: any) {
      this.logger.warn(`rental buffer notice ${id}: ${error?.message ?? error}`);
      return 0;
    }
  }
}

function rowCountry(row: BufferNoticeRow): string | null {
  return row.rental_location_listing?.business_location?.address?.country ?? null;
}

function rowZone(row: BufferNoticeRow): string {
  return listingZoneFor(rowCountry(row));
}

/** Due (listing wall clock) plus the frozen buffer, still on the listing wall clock. */
export function graceEndAt(row: Pick<BufferNoticeRow, 'end_at' | 'return_due_at' | 'return_buffer_hours'>): Date | null {
  const due = Date.parse(bookingReturnDueAt(row) ?? '');
  if (!Number.isFinite(due)) return null;
  return new Date(returnGraceEndMs(due, row.return_buffer_hours));
}

const NOTICE_FIELDS = `
  id
  start_at
  end_at
  return_due_at
  pickup_deadline_at
  return_buffer_hours
  rental_pricing_snapshot
  client { user_id }
  business { user_id }
  rental_location_listing {
    base_price_per_hour
    rental_item { name }
    business_location { address { country } }
  }
`;

const LIST_PICKUP_CLOSING = `
  query ListRentalPickupClosing($from: timestamptz!, $until: timestamptz!) {
    rental_bookings(
      where: {
        status: { _in: [reserved, confirmed] }
        actual_start_at: { _is_null: true }
        pickup_inspection_pending: { _eq: false }
        pickup_closing_notified_at: { _is_null: true }
        pickup_deadline_at: { _gte: $from, _lte: $until }
      }
    ) { ${NOTICE_FIELDS} }
  }
`;

const LIST_PAST_GRACE = `
  query ListRentalPastGrace($now: timestamptz!) {
    rental_bookings(
      where: {
        status: { _in: [active, awaiting_return] }
        renter_reported_returned_at: { _is_null: true }
        grace_ended_notified_at: { _is_null: true }
        pickup_window_hours: { _is_null: false }
        return_buffer_hours: { _gt: 0 }
        _or: [{ return_due_at: { _lte: $now } }, { end_at: { _lte: $now } }]
      }
    ) { ${NOTICE_FIELDS} }
  }
`;

const STAMP_PICKUP_CLOSING = `
  mutation StampRentalPickupClosing($id: uuid!, $at: timestamptz!) {
    update_rental_bookings(
      where: { id: { _eq: $id }, pickup_closing_notified_at: { _is_null: true } }
      _set: { pickup_closing_notified_at: $at }
    ) { affected_rows }
  }
`;

const STAMP_GRACE_ENDED = `
  mutation StampRentalGraceEnded($id: uuid!, $at: timestamptz!) {
    update_rental_bookings(
      where: { id: { _eq: $id }, grace_ended_notified_at: { _is_null: true } }
      _set: { grace_ended_notified_at: $at }
    ) { affected_rows }
  }
`;

/** Pickup deadline line for client notices; null unless one was frozen at accept. */
export function pickupDeadlineNotice(booking: {
  pickup_deadline_at?: string | null;
  pickup_window_hours?: number | null;
  rental_location_listing?: BufferNoticeRow['rental_location_listing'];
} | null | undefined): RentalPickupDeadlineNotice | null {
  if (!booking?.pickup_deadline_at || booking.pickup_window_hours == null) return null;
  const country = booking.rental_location_listing?.business_location?.address?.country ?? null;
  return {
    at: booking.pickup_deadline_at,
    hours: booking.pickup_window_hours,
    timeZone: rentalNoticeZone(resolveItemCountry(country)),
  };
}
