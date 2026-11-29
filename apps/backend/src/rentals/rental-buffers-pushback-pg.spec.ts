import { readFileSync } from 'fs';
import { join } from 'path';
import { Client } from 'pg';
import { BUFFERS_BASE_SCHEMA } from './rental-buffers-pg.test-util';
import { recreateScratchQaDatabase } from './rental-qa-db.test-util';

const root = join(__dirname, '../../../hasura/migrations/Rendasua');
const sql = (dir: string, file = 'up.sql') => readFileSync(join(root, dir, file), 'utf8');
const NOTICES = '20261128210000_rental_buffers_notices';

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
RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$ SELECT date_trunc('day', p_start AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' $$;
CREATE FUNCTION public.rental_end_of_start_day(p_start timestamptz, p_country text)
RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$ SELECT (date_trunc('day', p_start AT TIME ZONE 'UTC') + interval '1 day') AT TIME ZONE 'UTC' $$;
CREATE FUNCTION public.rental_early_start_return_due(
  p_start timestamptz, p_end timestamptz, p_snapshot jsonb, p_at timestamptz, p_country text
) RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$ SELECT p_end $$;
CREATE TABLE public.message_types (id text PRIMARY KEY, comment text);
`;

const H = 3_600_000;
/** Listing wall clock is UTC in this spec, so offsets from the real now are the bookings' own times. */
const rel = (hours: number) => new Date(Date.now() + hours * H).toISOString();

interface Booked {
  id: string;
  pickup_deadline_at: Date | null;
}

describe('late previous renter pushes the next pickup deadline back (Postgres)', () => {
  let db: Client;
  let listingId: string;

  const one = async <T = any>(text: string, params: unknown[] = []): Promise<T> =>
    (await db.query(text, params)).rows[0] as T;

  async function book(status: string, start: string, end: string): Promise<Booked> {
    const { id: requestId } = await one(
      'INSERT INTO rental_requests (rental_selection_windows) VALUES ($1) RETURNING id',
      [JSON.stringify([{ start_at: start, end_at: end, billing: 'hourly' }])]
    );
    const booked = await one<Booked>(
      `INSERT INTO rental_bookings (rental_request_id, rental_location_listing_id, status, start_at, end_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, pickup_deadline_at`,
      [requestId, listingId, status, start, end]
    );
    await db.query('INSERT INTO rental_booking_windows (rental_booking_id, start_at, end_at) VALUES ($1, $2, $3)', [
      booked.id,
      start,
      end,
    ]);
    return booked;
  }

  const deadline = async (id: string) =>
    (await one<Booked>('SELECT id, pickup_deadline_at FROM rental_bookings WHERE id = $1', [id])).pickup_deadline_at;

  const setStatus = (id: string, status: string) =>
    db.query('UPDATE rental_bookings SET status = $2 WHERE id = $1', [id, status]);

  beforeAll(async () => {
    db = new Client({ connectionString: await recreateScratchQaDatabase('buffers_pushback') });
    await db.connect();
    await db.query(BUFFERS_BASE_SCHEMA);
    await db.query(START_SCHEMA);
    await db.query(sql('20261125180700_rental_country_key_fold'));
    await db.query(sql('20261128190000_rental_buffers_availability'));
    await db.query(sql('20261128200000_rental_buffers_enforcement'));
    await db.query(sql(NOTICES));
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await db.query(
      'TRUNCATE rental_booking_windows, rental_bookings, rental_requests, rental_location_listings, rental_items, business_locations, businesses, addresses CASCADE'
    );
    const { id: addressId } = await one(`INSERT INTO addresses (country) VALUES ('CM') RETURNING id`);
    const { id: businessId } = await one('INSERT INTO businesses DEFAULT VALUES RETURNING id');
    const { id: locationId } = await one(
      'INSERT INTO business_locations (business_id, address_id) VALUES ($1, $2) RETURNING id',
      [businessId, addressId]
    );
    const { id: itemId } = await one('INSERT INTO rental_items (business_id) VALUES ($1) RETURNING id', [businessId]);
    ({ id: listingId } = await one(
      'INSERT INTO rental_location_listings (rental_item_id, business_location_id, units_available) VALUES ($1, $2, 1) RETURNING id',
      [itemId, locationId]
    ));
  });

  /** Earlier rental 5h-3h ago, buffer 2h, so the next renter could start exactly 1h ago. */
  async function lateScenario() {
    const earlier = await book('confirmed', rel(-5), rel(-3));
    const next = await book('confirmed', rel(-1), rel(6));
    await setStatus(earlier.id, 'awaiting_return');
    return { earlier, next };
  }

  it('moves the deadline to the return time plus the pickup window when the unit comes back', async () => {
    const { earlier, next } = await lateScenario();
    const before = (await deadline(next.id))!.getTime();
    expect(Math.abs(before - (Date.now() + 1 * H))).toBeLessThan(60_000); // start 1h ago + 2h window
    await db.query(`UPDATE rental_bookings SET pickup_closing_notified_at = now() WHERE id = $1`, [next.id]);
    await setStatus(earlier.id, 'completed');
    const after = (await deadline(next.id))!.getTime();
    expect(Math.abs(after - (Date.now() + 2 * H))).toBeLessThan(60_000); // returned now + 2h window
    const stamp = await one('SELECT pickup_closing_notified_at FROM rental_bookings WHERE id = $1', [next.id]);
    expect(stamp.pickup_closing_notified_at).toBeNull();
  });

  it('never moves a deadline earlier', async () => {
    const earlier = await book('confirmed', rel(-9), rel(-7));
    const next = await book('confirmed', rel(-5), rel(8));
    await setStatus(earlier.id, 'awaiting_return');
    await db.query('UPDATE rental_bookings SET pickup_deadline_at = $2 WHERE id = $1', [next.id, rel(4)]);
    await setStatus(earlier.id, 'completed');
    expect(Math.abs((await deadline(next.id))!.getTime() - Date.parse(rel(4)))).toBeLessThan(60_000);
  });

  it('caps the pushed deadline at the booking end', async () => {
    const earlier = await book('confirmed', rel(-9), rel(-7));
    const next = await book('confirmed', rel(-5), rel(0.5));
    await setStatus(earlier.id, 'awaiting_return');
    await db.query('UPDATE rental_bookings SET pickup_deadline_at = $2 WHERE id = $1', [next.id, rel(-3)]);
    await setStatus(earlier.id, 'completed');
    expect(Math.abs((await deadline(next.id))!.getTime() - Date.parse(rel(0.5)))).toBeLessThan(60_000);
  });

  it('leaves a booking that starts later alone (on-time return inside the grace)', async () => {
    const earlier = await book('confirmed', rel(-5), rel(-3));
    const later = await book('confirmed', rel(3), rel(6));
    const before = await deadline(later.id);
    await setStatus(earlier.id, 'active');
    await setStatus(earlier.id, 'completed');
    expect(await deadline(later.id)).toEqual(before);
  });

  it('leaves an already ended or started booking alone', async () => {
    const earlier = await book('confirmed', rel(-20), rel(-18));
    const ended = await book('confirmed', rel(-16), rel(-14));
    const started = await book('confirmed', rel(-12), rel(5));
    await db.query('UPDATE rental_bookings SET actual_start_at = now() WHERE id = $1', [started.id]);
    const beforeEnded = await deadline(ended.id);
    const beforeStarted = await deadline(started.id);
    await setStatus(earlier.id, 'awaiting_return');
    await setStatus(earlier.id, 'completed');
    expect(await deadline(ended.id)).toEqual(beforeEnded);
    expect(await deadline(started.id)).toEqual(beforeStarted);
  });

  it('down drops the trigger; up applies again', async () => {
    await db.query(sql(NOTICES, 'down.sql'));
    const { n } = await one<{ n: number }>(`SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'rental_push_back_pickup_deadlines'`);
    expect(n).toBe(0);
    await db.query(sql(NOTICES));
    await db.query(sql(NOTICES));
  });
});
