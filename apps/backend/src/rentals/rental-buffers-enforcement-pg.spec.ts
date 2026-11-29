import { readFileSync } from 'fs';
import { join } from 'path';
import { Client } from 'pg';
import { BUFFERS_BASE_SCHEMA } from './rental-buffers-pg.test-util';
import { recreateScratchQaDatabase } from './rental-qa-db.test-util';

const root = join(__dirname, '../../../hasura/migrations/Rendasua');
const sql = (dir: string, file = 'up.sql') => readFileSync(join(root, dir, file), 'utf8');
const ENFORCEMENT = '20261128200000_rental_buffers_enforcement';

/** Start columns plus UTC clock stubs, so the spec isolates the deadline and in-use rules. */
const START_SCHEMA = `
CREATE TABLE public.rental_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_selection_windows jsonb
);
ALTER TABLE public.rental_bookings
  ADD COLUMN start_at timestamptz,
  ADD COLUMN end_at timestamptz,
  ADD COLUMN actual_start_at timestamptz,
  ADD COLUMN return_due_at timestamptz,
  ADD COLUMN rental_pricing_snapshot jsonb,
  ADD COLUMN inspection_policy_version integer,
  ADD COLUMN pickup_ack_current boolean,
  ADD COLUMN pickup_accepted_version_id uuid,
  ADD COLUMN pickup_current_version_id uuid,
  ADD COLUMN updated_at timestamptz;
CREATE FUNCTION public.rental_wall_now(p_at timestamptz, p_country text)
RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$ SELECT p_at $$;
CREATE FUNCTION public.rental_start_opens_at(p_start timestamptz, p_country text)
RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$ SELECT date_trunc('day', p_start) $$;
CREATE FUNCTION public.rental_early_start_return_due(
  p_start timestamptz, p_end timestamptz, p_snapshot jsonb, p_at timestamptz, p_country text
) RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$ SELECT p_end $$;
`;

const at = (hhmm: string, d = '2030-03-10') => `${d}T${hhmm}:00Z`;

interface Booked {
  id: string;
  pickup_window_hours: number | null;
  return_buffer_hours: number;
  pickup_deadline_at: Date | null;
}

describe('rental buffer enforcement SQL on Postgres', () => {
  let db: Client;
  let listingId: string;

  const one = async <T = any>(text: string, params: unknown[] = []): Promise<T> =>
    (await db.query(text, params)).rows[0] as T;

  async function setFlag(on: boolean): Promise<void> {
    await db.query(`UPDATE application_configurations SET boolean_value = $1 WHERE config_key = 'rentals_buffers_enabled'`, [on]);
  }

  async function seedListing(units: number): Promise<void> {
    const { id: addressId } = await one(`INSERT INTO addresses (country) VALUES ('CM') RETURNING id`);
    const { id: businessId } = await one('INSERT INTO businesses DEFAULT VALUES RETURNING id');
    const { id: locationId } = await one(
      'INSERT INTO business_locations (business_id, address_id) VALUES ($1, $2) RETURNING id',
      [businessId, addressId]
    );
    const { id: itemId } = await one('INSERT INTO rental_items (business_id) VALUES ($1) RETURNING id', [businessId]);
    ({ id: listingId } = await one(
      'INSERT INTO rental_location_listings (rental_item_id, business_location_id, units_available) VALUES ($1, $2, $3) RETURNING id',
      [itemId, locationId, units]
    ));
  }

  async function book(status: string, start: string, end: string, billing = 'hourly'): Promise<Booked> {
    const { id: requestId } = await one(
      'INSERT INTO rental_requests (rental_selection_windows) VALUES ($1) RETURNING id',
      [JSON.stringify([{ start_at: start, end_at: end, billing }])]
    );
    const booked = await one<Booked>(
      `INSERT INTO rental_bookings (rental_request_id, rental_location_listing_id, status, start_at, end_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, pickup_window_hours, return_buffer_hours, pickup_deadline_at`,
      [requestId, listingId, status, start, end]
    );
    await db.query('INSERT INTO rental_booking_windows (rental_booking_id, start_at, end_at) VALUES ($1, $2, $3)', [
      booked.id,
      start,
      end,
    ]);
    return booked;
  }

  const start = (id: string, nowIso: string) =>
    db.query('SELECT id, status FROM rental_mark_started($1, $2)', [id, nowIso]);

  beforeAll(async () => {
    db = new Client({ connectionString: await recreateScratchQaDatabase('buffers_enforce') });
    await db.connect();
    await db.query(BUFFERS_BASE_SCHEMA);
    await db.query(START_SCHEMA);
    await db.query(sql('20261125180700_rental_country_key_fold'));
    await db.query(sql('20261128190000_rental_buffers_availability'));
    await db.query(sql(ENFORCEMENT));
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await db.query(
      'TRUNCATE rental_booking_windows, rental_bookings, rental_requests, rental_location_listings, rental_items, business_locations, businesses, addresses CASCADE'
    );
    await setFlag(false);
    await seedListing(1);
  });

  it('flag off freezes nothing and starts like before', async () => {
    const b = await book('confirmed', at('10:00'), at('18:00'));
    expect(b.pickup_window_hours).toBeNull();
    expect(b.pickup_deadline_at).toBeNull();
    expect(b.return_buffer_hours).toBe(0);
    expect((await start(b.id, at('16:00'))).rows).toEqual([{ id: b.id, status: 'active' }]);
  });

  it('flag on freezes the effective hours and the hourly pickup deadline', async () => {
    await setFlag(true);
    await db.query('UPDATE rental_location_listings SET pickup_window_hours = 3, return_buffer_hours = 1 WHERE id = $1', [listingId]);
    const b = await book('confirmed', at('10:00'), at('18:00'));
    expect(b.pickup_window_hours).toBe(3);
    expect(b.return_buffer_hours).toBe(1);
    expect(b.pickup_deadline_at?.toISOString()).toBe('2030-03-10T13:00:00.000Z');
    await db.query('UPDATE rental_location_listings SET pickup_window_hours = 1 WHERE id = $1', [listingId]);
    const frozen = await one<Booked>('SELECT pickup_window_hours FROM rental_bookings WHERE id = $1', [b.id]);
    expect(frozen.pickup_window_hours).toBe(3);
  });

  it('caps the deadline at end_at and keeps end_at for an all-day first window', async () => {
    await setFlag(true);
    const short = await book('confirmed', at('10:00'), at('11:00'));
    expect(short.pickup_deadline_at?.toISOString()).toBe('2030-03-10T11:00:00.000Z');
    await db.query('TRUNCATE rental_booking_windows, rental_bookings CASCADE');
    const allDay = await book('confirmed', at('00:00'), at('00:00', '2030-03-12'), 'all_day');
    expect(allDay.pickup_deadline_at?.toISOString()).toBe('2030-03-12T00:00:00.000Z');
  });

  it('allows an early start on the pickup day and refuses one after the deadline', async () => {
    await setFlag(true);
    const b = await book('confirmed', at('10:00'), at('18:00'));
    const late = await start(b.id, at('12:00')).catch((e) => e);
    expect(late.message).toBe('rental_pickup_window_closed');
    expect((await start(b.id, at('07:00'))).rows[0].status).toBe('active');
  });

  it('keeps enforcing a frozen deadline after the flag is turned off', async () => {
    await setFlag(true);
    const b = await book('confirmed', at('10:00'), at('18:00'));
    await setFlag(false);
    await expect(start(b.id, at('12:30'))).rejects.toThrow('rental_pickup_window_closed');
  });

  it('refuses a start while the unit is still out on an earlier rental', async () => {
    await setFlag(true);
    const earlier = await book('confirmed', at('06:00', '2030-03-09'), at('08:00', '2030-03-09'));
    await db.query(`UPDATE rental_bookings SET status = 'awaiting_return' WHERE id = $1`, [earlier.id]);
    const next = await book('confirmed', at('10:00'), at('18:00')).catch((e) => e);
    expect(next.message).toBe('rental_request_unavailable');
    await setFlag(false);
    const legacy = await book('confirmed', at('10:00'), at('18:00'));
    await setFlag(true);
    await expect(start(legacy.id, at('10:30'))).rejects.toThrow('rental_unit_still_in_use');
    await db.query(`UPDATE rental_bookings SET status = 'completed' WHERE id = $1`, [earlier.id]);
    expect((await start(legacy.id, at('10:30'))).rows[0].status).toBe('active');
  });

  it('down removes the freeze and restores the previous start function; up applies again', async () => {
    await db.query(sql(ENFORCEMENT, 'down.sql'));
    const { n } = await one<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_proc WHERE proname IN ('rental_booking_freeze_buffers', 'rental_pickup_deadline', 'rental_first_window_billing')`
    );
    expect(n).toBe(0);
    const { body } = await one<{ body: string }>(`SELECT prosrc AS body FROM pg_proc WHERE proname = 'rental_mark_started'`);
    expect(body).not.toContain('rental_pickup_window_closed');
    await db.query(sql(ENFORCEMENT));
    await db.query(sql(ENFORCEMENT));
  });
});
