import { readFileSync } from 'fs';
import { join } from 'path';

const hasura = join(__dirname, '../../../hasura');
const dir = join(hasura, 'migrations/Rendasua/20261128190000_rental_buffers_availability');
const up = readFileSync(join(dir, 'up.sql'), 'utf8');
const down = readFileSync(join(dir, 'down.sql'), 'utf8');
const table = (name: string) =>
  readFileSync(join(hasura, `metadata/databases/Rendasua/tables/public_${name}.yaml`), 'utf8');

describe('rental buffers migration', () => {
  it('ships without a feature flag and seeds only the two hour defaults', () => {
    expect(up).not.toContain('rentals_buffers_enabled');
    expect(up).not.toContain('rental_buffers_enabled');
    expect(up).toContain("'rental_pickup_window_hours'");
    expect(up).toContain("'rental_return_buffer_hours'");
  });

  it('keeps the legacy peak function signatures so existing callers keep working', () => {
    expect(up).toMatch(/FUNCTION public\.rental_peak_units_held\(\s*p_listing_id uuid,\s*p_start timestamptz,\s*p_end timestamptz,\s*p_now timestamptz\s*\)/);
    expect(up).toMatch(/FUNCTION public\.rental_peak_units_held_except\([\s\S]*?p_exclude_request_id uuid\s*\)/);
  });

  it('locks the listing row before the capacity check', () => {
    expect(up).toMatch(/FROM public\.rental_location_listings\s+WHERE id = v_booking\.rental_location_listing_id\s+FOR NO KEY UPDATE/);
    expect(up).toMatch(/RAISE EXCEPTION 'rental_request_unavailable'/);
  });

  it('down drops every new trigger, function, column and seed', () => {
    for (const name of [
      'rental_capacity_guard_window',
      'rental_capacity_guard_booking',
      'rental_booking_buffer_sync',
      'rental_window_blocked_end',
      'rental_peak_units_core',
      'rental_config_row',
      'blocked_end_at',
      'pickup_deadline_at',
      'rental_pickup_window_hours',
    ]) {
      expect(down).toContain(name);
    }
  });

  it('exposes the buffer columns to the roles that read and edit them', () => {
    expect(table('rental_location_listings').match(/- return_buffer_hours/g)).toHaveLength(5);
    expect(table('rental_location_listings').match(/- pickup_window_hours/g)).toHaveLength(5);
    expect(table('rental_bookings').match(/- pickup_deadline_at/g)).toHaveLength(2);
    expect(table('business_locations').match(/- rental_return_buffer_hours/g)).toHaveLength(2);
    expect(table('businesses').match(/- rental_return_buffer_hours/g)).toHaveLength(1);
  });

  it('never lets the business write the frozen booking values', () => {
    expect(table('rental_bookings')).not.toMatch(/update_permissions[\s\S]*return_buffer_hours/);
  });
});
