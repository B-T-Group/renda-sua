import { readFileSync } from 'fs';
import { join } from 'path';
import { Client } from 'pg';
import { recreateScratchQaDatabase } from './rental-qa-db.test-util';

const root = join(__dirname, '../../../hasura/migrations/Rendasua');
const migration = join(root, '20261128190000_rental_buffers_availability');

const schema = `
CREATE TABLE public.addresses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), country text);
CREATE TABLE public.businesses (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.business_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  address_id uuid REFERENCES public.addresses(id)
);
CREATE TABLE public.rental_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id)
);
CREATE TABLE public.rental_location_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_item_id uuid NOT NULL REFERENCES public.rental_items(id),
  business_location_id uuid NOT NULL REFERENCES public.business_locations(id),
  units_available integer NOT NULL DEFAULT 1
);
CREATE TABLE public.rental_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_request_id uuid,
  rental_location_listing_id uuid NOT NULL REFERENCES public.rental_location_listings(id),
  status text NOT NULL,
  units_booked integer NOT NULL DEFAULT 1,
  contract_expires_at timestamptz
);
CREATE TABLE public.rental_booking_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_booking_id uuid NOT NULL REFERENCES public.rental_bookings(id),
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.application_configurations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  config_key text NOT NULL,
  config_name text,
  description text,
  data_type text,
  boolean_value boolean,
  number_value numeric,
  min_value numeric,
  max_value numeric,
  country_code varchar(2),
  status text,
  version integer,
  tags text[]
);
CREATE FUNCTION public.rental_status_holds_units(p_status text, p_expires timestamptz, p_now timestamptz)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_status IN ('reserved', 'confirmed', 'active', 'awaiting_return')
    OR (p_status = 'proposed' AND p_expires IS NOT NULL AND p_expires > p_now);
$$;
CREATE FUNCTION public.rental_booking_country(p_listing_id uuid)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT a.country
    FROM public.rental_location_listings l
    JOIN public.business_locations bl ON bl.id = l.business_location_id
    JOIN public.addresses a ON a.id = bl.address_id
   WHERE l.id = p_listing_id;
$$;
`;

type Win = [string, string];

interface Listing {
  listingId: string;
  locationId: string;
  businessId: string;
}

const day = (hhmm: string, d = '2030-03-10') => `${d}T${hhmm}:00Z`;

describe('rental buffers SQL on Postgres', () => {
  let url: string;
  let db: Client;

  const one = async <T = any>(sql: string, params: unknown[] = []): Promise<T> =>
    (await db.query(sql, params)).rows[0] as T;

  async function seed(units = 1, country = 'Cameroon'): Promise<Listing> {
    const { id: addressId } = await one('INSERT INTO addresses (country) VALUES ($1) RETURNING id', [country]);
    const { id: businessId } = await one('INSERT INTO businesses DEFAULT VALUES RETURNING id');
    const { id: locationId } = await one(
      'INSERT INTO business_locations (business_id, address_id) VALUES ($1, $2) RETURNING id',
      [businessId, addressId]
    );
    const { id: itemId } = await one('INSERT INTO rental_items (business_id) VALUES ($1) RETURNING id', [businessId]);
    const { id: listingId } = await one(
      'INSERT INTO rental_location_listings (rental_item_id, business_location_id, units_available) VALUES ($1, $2, $3) RETURNING id',
      [itemId, locationId, units]
    );
    return { listingId, locationId, businessId };
  }

  async function book(
    c: Client,
    listingId: string,
    status: string,
    windows: Win[],
    opts: { units?: number; buffer?: number } = {}
  ): Promise<string> {
    const { rows } = await c.query(
      `INSERT INTO rental_bookings (rental_location_listing_id, status, units_booked, return_buffer_hours, contract_expires_at)
       VALUES ($1, $2, $3, $4, now() + interval '1 day') RETURNING id`,
      [listingId, status, opts.units ?? 1, opts.buffer ?? 2]
    );
    for (const [start, end] of windows) {
      await c.query('INSERT INTO rental_booking_windows (rental_booking_id, start_at, end_at) VALUES ($1, $2, $3)', [
        rows[0].id,
        start,
        end,
      ]);
    }
    return rows[0].id;
  }

  const peak = async (listingId: string, start: string, end: string): Promise<number> =>
    (await one<{ p: number }>('SELECT rental_peak_units_held($1, $2, $3, now()) AS p', [listingId, start, end])).p;

  const applyUp = () => db.query(readFileSync(join(migration, 'up.sql'), 'utf8'));

  beforeAll(async () => {
    url = await recreateScratchQaDatabase('buffers');
    db = new Client({ connectionString: url });
    await db.connect();
    await db.query(schema);
    await db.query(readFileSync(join(root, '20261125180700_rental_country_key_fold/up.sql'), 'utf8'));
    await applyUp();
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await db.query('TRUNCATE rental_booking_windows, rental_bookings, rental_location_listings, rental_items, business_locations, businesses, addresses CASCADE');
  });

  it('seeds both defaults at 2h with their ranges and no feature flag', async () => {
    const rows = (
      await db.query(
        `SELECT config_key, boolean_value, number_value::int AS n, min_value::int AS min, max_value::int AS max
           FROM application_configurations WHERE config_key LIKE 'rental%_hours' ORDER BY config_key`
      )
    ).rows;
    const flag = await db.query(`SELECT 1 FROM application_configurations WHERE config_key = 'rentals_buffers_enabled'`);
    expect(flag.rowCount).toBe(0);
    expect(rows).toEqual([
      { config_key: 'rental_pickup_window_hours', boolean_value: null, n: 2, min: 1, max: 24 },
      { config_key: 'rental_return_buffer_hours', boolean_value: null, n: 2, min: 0, max: 24 },
    ]);
  });

  it('stamps blocked_end_at from the booking buffer and follows buffer changes', async () => {
    const { listingId } = await seed();
    const id = await book(db, listingId, 'confirmed', [[day('10:00'), day('14:00')]], { buffer: 3 });
    const blocked = async () =>
      (await one<{ b: Date }>('SELECT blocked_end_at AS b FROM rental_booking_windows WHERE rental_booking_id = $1', [id])).b.toISOString();
    expect(await blocked()).toBe('2030-03-10T17:00:00.000Z');
    await db.query('UPDATE rental_bookings SET return_buffer_hours = 0 WHERE id = $1', [id]);
    expect(await blocked()).toBe('2030-03-10T14:00:00.000Z');
  });

  it('blocks the return buffer on both sides of a booking', async () => {
    const { listingId } = await seed(1);
    await book(db, listingId, 'confirmed', [[day('16:00'), day('20:00')]], { buffer: 2 });
    expect(await peak(listingId, day('12:00'), day('15:00'))).toBe(1);
    expect(await peak(listingId, day('10:00'), day('14:00'))).toBe(0);
    expect(await peak(listingId, day('21:00'), day('23:00'))).toBe(1);
    expect(await peak(listingId, day('22:00'), day('23:00'))).toBe(0);
  });

  it('resolves listing > location > business > country > global > 2', async () => {
    const { listingId, locationId, businessId } = await seed(1, 'Cameroon');
    const hours = async () =>
      (await one<{ h: number }>('SELECT rental_effective_return_buffer_hours($1) AS h', [listingId])).h;
    await db.query(`UPDATE application_configurations SET number_value = 5 WHERE config_key = 'rental_return_buffer_hours'`);
    expect(await hours()).toBe(5);
    await db.query(
      `INSERT INTO application_configurations (config_key, data_type, number_value, country_code, status, version)
       VALUES ('rental_return_buffer_hours', 'number', 4, 'CM', 'active', 1)`
    );
    expect(await hours()).toBe(4);
    await db.query('UPDATE businesses SET rental_return_buffer_hours = 3 WHERE id = $1', [businessId]);
    expect(await hours()).toBe(3);
    await db.query('UPDATE business_locations SET rental_return_buffer_hours = 1 WHERE id = $1', [locationId]);
    expect(await hours()).toBe(1);
    await db.query('UPDATE rental_location_listings SET return_buffer_hours = 0 WHERE id = $1', [listingId]);
    expect(await hours()).toBe(0);
    await db.query(`DELETE FROM application_configurations WHERE config_key = 'rental_return_buffer_hours'`);
    await db.query('UPDATE rental_location_listings SET return_buffer_hours = NULL WHERE id = $1', [listingId]);
    await db.query('UPDATE business_locations SET rental_return_buffer_hours = NULL WHERE id = $1', [locationId]);
    await db.query('UPDATE businesses SET rental_return_buffer_hours = NULL WHERE id = $1', [businessId]);
    expect(await hours()).toBe(2);
    await applyUp();
  });

  it('rejects override hours outside the allowed ranges', async () => {
    const { listingId } = await seed();
    await expect(db.query('UPDATE rental_location_listings SET pickup_window_hours = 0 WHERE id = $1', [listingId])).rejects.toThrow(
      /pickup_window_hours_range/
    );
    await expect(db.query('UPDATE rental_location_listings SET return_buffer_hours = 25 WHERE id = $1', [listingId])).rejects.toThrow(
      /return_buffer_hours_range/
    );
  });

  it('a 1-3 PM booking blocks 3-5 PM and allows a start at 5 PM (default 2h return buffer)', async () => {
    const { listingId } = await seed(1);
    await book(db, listingId, 'confirmed', [[day('13:00'), day('15:00')]], { buffer: 2 });
    const refused = (start: string, end: string) =>
      book(db, listingId, 'proposed', [[start, end]], { buffer: 0 }).catch((e) => e.message);
    expect(await refused(day('15:00'), day('16:00'))).toBe('rental_request_unavailable');
    expect(await refused(day('16:59'), day('18:00'))).toBe('rental_request_unavailable');
    await expect(book(db, listingId, 'proposed', [[day('17:00'), day('18:00')]], { buffer: 0 })).resolves.toBeTruthy();
    expect(await peak(listingId, day('15:00'), day('16:30'))).toBe(1);
    expect(await peak(listingId, day('17:00'), day('17:30'))).toBe(1); // only the new 5 PM booking
  });

  it('the gap also applies before a booking and to all-day windows', async () => {
    const { listingId } = await seed(1);
    await book(db, listingId, 'confirmed', [[day('17:00'), day('19:00')]], { buffer: 2 });
    // a new booking needs its own buffer before the next one starts: 13-15 + 2h ends at 17:00
    await expect(book(db, listingId, 'proposed', [[day('13:00'), day('15:00')]], { buffer: 2 })).resolves.toBeTruthy();
    await expect(book(db, listingId, 'proposed', [[day('14:00'), day('16:00')]], { buffer: 2 })).rejects.toThrow(
      'rental_request_unavailable'
    );
    const dayWin: Win = [day('00:00', '2030-03-20'), day('23:59', '2030-03-20')];
    await book(db, listingId, 'confirmed', [dayWin], { buffer: 2 });
    await expect(
      book(db, listingId, 'proposed', [[day('00:00', '2030-03-21'), day('23:59', '2030-03-21')]], { buffer: 2 })
    ).rejects.toThrow('rental_request_unavailable');
    await expect(
      book(db, listingId, 'proposed', [[day('00:00', '2030-03-22'), day('23:59', '2030-03-22')]], { buffer: 2 })
    ).resolves.toBeTruthy();
  });

  it('rejects extending a booking into the buffer of the next booking', async () => {
    const { listingId } = await seed(1);
    const first = await book(db, listingId, 'confirmed', [[day('13:00'), day('15:00')]], { buffer: 2 });
    await book(db, listingId, 'confirmed', [[day('18:00'), day('20:00')]], { buffer: 2 });
    const extendTo = (end: string) =>
      db.query('UPDATE rental_booking_windows SET end_at = $2 WHERE rental_booking_id = $1', [first, end]);
    // 16:00 + 2h buffer = 18:00, exactly when the next booking starts: allowed
    await expect(extendTo(day('16:00'))).resolves.toBeTruthy();
    const err = await extendTo(day('16:30')).catch((e) => e);
    expect(err.message).toBe('rental_request_unavailable');
    expect(err.detail).toBe('rental_capacity_exceeded');
    // a longer buffer on the booking (units or buffer increase) is held to the same gap
    await expect(db.query('UPDATE rental_bookings SET return_buffer_hours = 3 WHERE id = $1', [first])).rejects.toThrow(
      'rental_request_unavailable'
    );
  });

  it('an ongoing rental holds its unit on every date until completed', async () => {
    const { listingId } = await seed(1);
    const ongoing = await book(db, listingId, 'awaiting_return', [[day('08:00', '2030-03-01'), day('10:00', '2030-03-01')]]);
    expect(await peak(listingId, day('10:00', '2030-04-20'), day('12:00', '2030-04-20'))).toBe(1);
    await db.query(`UPDATE rental_bookings SET status = 'completed' WHERE id = $1`, [ongoing]);
    expect(await peak(listingId, day('10:00', '2030-04-20'), day('12:00', '2030-04-20'))).toBe(0);
  });

  it('the guard rejects a booking inside another booking buffer', async () => {
    const { listingId } = await seed(1);
    await book(db, listingId, 'confirmed', [[day('10:00'), day('14:00')]], { buffer: 2 });
    const err = await book(db, listingId, 'proposed', [[day('15:00'), day('17:00')]]).catch((e) => e);
    expect(err.message).toBe('rental_request_unavailable');
    expect(err.detail).toBe('rental_capacity_exceeded');
    await expect(book(db, listingId, 'proposed', [[day('16:00'), day('17:00')]], { buffer: 0 })).resolves.toBeTruthy();
  });

  it('the guard counts units on multi-unit listings and ongoing rentals', async () => {
    const { listingId } = await seed(2);
    await book(db, listingId, 'active', [[day('08:00', '2030-03-01'), day('10:00', '2030-03-01')]]);
    await expect(book(db, listingId, 'confirmed', [[day('10:00'), day('12:00')]])).resolves.toBeTruthy();
    await expect(book(db, listingId, 'confirmed', [[day('11:00'), day('12:00')]])).rejects.toThrow('rental_request_unavailable');
    await expect(book(db, listingId, 'confirmed', [[day('15:00'), day('16:00')]])).resolves.toBeTruthy();
  });

  it('the guard blocks reviving a cancelled booking into a full slot but not an earlier booking starting', async () => {
    const { listingId } = await seed(1);
    const first = await book(db, listingId, 'confirmed', [[day('08:00'), day('10:00')]], { buffer: 0 });
    const later = await book(db, listingId, 'confirmed', [[day('12:00'), day('14:00')]], { buffer: 0 });
    await expect(db.query(`UPDATE rental_bookings SET status = 'active' WHERE id = $1`, [first])).resolves.toBeTruthy();
    await db.query(`UPDATE rental_bookings SET status = 'completed' WHERE id = $1`, [first]);
    await db.query(`UPDATE rental_bookings SET status = 'cancelled' WHERE id = $1`, [later]);
    await book(db, listingId, 'confirmed', [[day('12:00'), day('13:00')]], { buffer: 0 });
    await expect(db.query(`UPDATE rental_bookings SET status = 'confirmed' WHERE id = $1`, [later])).rejects.toThrow(
      'rental_request_unavailable'
    );
  });

  it('serializes two concurrent bookings for the last unit: exactly one commits', async () => {
    const { listingId } = await seed(1);
    const a = new Client({ connectionString: url });
    const b = new Client({ connectionString: url });
    await Promise.all([a.connect(), b.connect()]);
    try {
      await a.query('BEGIN');
      await b.query('BEGIN');
      await book(a, listingId, 'confirmed', [[day('10:00'), day('12:00')]]);
      const second = book(b, listingId, 'confirmed', [[day('11:00'), day('13:00')]]).catch((e) => e);
      await new Promise((r) => setTimeout(r, 200));
      await a.query('COMMIT');
      const result = await second;
      await b.query('ROLLBACK');
      expect(result).toBeInstanceOf(Error);
      expect(result.message).toBe('rental_request_unavailable');
    } finally {
      await Promise.all([a.end(), b.end()]);
    }
    const { n } = await one<{ n: number }>(
      'SELECT count(*)::int AS n FROM rental_bookings WHERE rental_location_listing_id = $1',
      [listingId]
    );
    expect(n).toBe(1);
  });

  it('with zero buffers the peak equals the previous rule; down restores it and up applies again', async () => {
    const { listingId } = await seed(5);
    await db.query('UPDATE rental_location_listings SET return_buffer_hours = 0 WHERE id = $1', [listingId]);
    const zero = { buffer: 0 };
    await book(db, listingId, 'confirmed', [[day('08:00'), day('12:00')], [day('14:00'), day('16:00')]], { units: 2, ...zero });
    await book(db, listingId, 'cancelled', [[day('09:00'), day('10:00')]], { units: 3, ...zero });
    await book(db, listingId, 'proposed', [[day('11:00'), day('15:00')]], zero);
    const ranges: Win[] = [
      [day('00:00'), day('23:59')],
      [day('09:30'), day('10:30')],
      [day('12:00'), day('14:00')],
      [day('15:00'), day('18:00')],
      [day('06:00', '2030-03-09'), day('06:30', '2030-03-09')],
    ];
    const all = () => Promise.all(ranges.map(([s, e]) => peak(listingId, s, e)));
    const current = await all();
    expect(current).toEqual([3, 2, 1, 2, 0]);
    await db.query(readFileSync(join(migration, 'down.sql'), 'utf8'));
    const { n } = await one<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_proc WHERE proname IN ('rental_peak_units_core', 'rental_assert_booking_capacity')`
    );
    expect(n).toBe(0);
    expect(await all()).toEqual(current);
    await db.query('TRUNCATE rental_booking_windows, rental_bookings CASCADE');
    await applyUp();
    const cols = await one<{ n: number }>(
      `SELECT count(*)::int AS n FROM information_schema.columns WHERE column_name = 'blocked_end_at'`
    );
    expect(cols.n).toBe(1);
  });
});
