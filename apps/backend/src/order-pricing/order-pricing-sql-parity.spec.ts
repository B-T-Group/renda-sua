import { readFileSync } from 'fs';
import { join } from 'path';
import {
  COMMISSION_FORMULA,
  COMMISSION_PRICING_MODE_ADDED,
  COMMISSION_PRICING_MODE_INCLUDED,
} from './order-pricing.util';
import {
  AFRICA_ITEM_COMMISSION_PERCENT,
  DEFAULT_ITEM_COMMISSION_PERCENT,
  DEFAULT_RESTAURANT_COMMISSION_PERCENT,
  ITEM_COMMISSION_CONFIG_KEY,
  RESTAURANT_COMMISSION_CONFIG_KEY,
} from '../commissions/business-account-type';

const MIGRATIONS = join(__dirname, '../../../hasura/migrations/Rendasua');
const latestSql = readFileSync(
  join(MIGRATIONS, '20261219140000_configurable_commissions_remove_promo_tiers/up.sql'),
  'utf8'
);

describe('net pricing SQL parity', () => {
  it('SQL commission formula matches COMMISSION_FORMULA (flat)', () => {
    expect(COMMISSION_FORMULA).toBe('flat');
    expect(latestSql).toContain(`SELECT '${COMMISSION_FORMULA}'::text`);
  });

  it('SQL configurable commission keys and defaults match backend constants', () => {
    expect(latestSql).toContain(`'${ITEM_COMMISSION_CONFIG_KEY}'`);
    expect(latestSql).toContain(`'${RESTAURANT_COMMISSION_CONFIG_KEY}'`);
    expect(latestSql).toContain(`WHEN norm.is_restaurant THEN ${DEFAULT_RESTAURANT_COMMISSION_PERCENT}.00`);
    expect(latestSql).toContain(`WHEN norm.country IN ('CM', 'GA', 'TG', 'BJ', 'CI', 'CG', 'CD') THEN ${AFRICA_ITEM_COMMISSION_PERCENT}.00`);
    expect(latestSql).toContain(`ELSE ${DEFAULT_ITEM_COMMISSION_PERCENT}.00`);
  });

  it('SQL pickup price uses the exact same rate as delivery (no separate 6% pickup rate)', () => {
    expect(latestSql).toContain('public.business_inventory_client_pickup_price(');
    expect(latestSql).toContain('SELECT public.business_inventory_client_price(business_inventory_row);');
  });

  it('price migration is snapshot-first and convert-once', () => {
    const pm = readFileSync(
      join(MIGRATIONS, '20261212223000_merchant_net_price_migration/up.sql'),
      'utf8'
    );
    expect(pm).toContain('ON CONFLICT (table_name, row_id) DO NOTHING');
    expect(pm.match(/b\.applied_at IS NULL/g)?.length).toBe(3);
  });

  it('SQL dual commission_pricing_mode migration matches backend constants and refreshes only the updated location', () => {
    const modeUp = readFileSync(
      join(MIGRATIONS, '20261226210000_location_commission_pricing_mode/up.sql'),
      'utf8'
    );
    const modeDown = readFileSync(
      join(MIGRATIONS, '20261226210000_location_commission_pricing_mode/down.sql'),
      'utf8'
    );
    expect(modeUp).toContain(`DEFAULT '${COMMISSION_PRICING_MODE_ADDED}'`);
    expect(modeUp).toContain(
      `CHECK (commission_pricing_mode IN ('${COMMISSION_PRICING_MODE_ADDED}', '${COMMISSION_PRICING_MODE_INCLUDED}'))`
    );
    expect(modeUp).toContain('ALTER TABLE public.orders');
    expect(modeUp).toContain("= 'included_in_price'");
    expect(modeUp).toContain('THEN business_inventory_row.selling_price');
    expect(modeUp).toContain('WHERE bi.business_location_id = NEW.id');
    expect(modeUp).toContain("set_config('rendasua.buyer_price_refresh', 'on', true)");
    expect(modeUp).toContain('trg_business_locations_refresh_buyer_prices_mode');
    expect(modeDown).toContain('DROP TRIGGER IF EXISTS trg_business_locations_refresh_buyer_prices_mode');
    expect(modeDown).toContain('DROP COLUMN IF EXISTS commission_pricing_mode');
  });

  it('new migration defaults NEW business locations to included_in_price without updating existing rows', () => {
    const dir = join(MIGRATIONS, '20261229041500_default_new_locations_commission_included');
    const up = readFileSync(join(dir, 'up.sql'), 'utf8');
    const down = readFileSync(join(dir, 'down.sql'), 'utf8');
    expect(up).toContain(
      `ALTER COLUMN commission_pricing_mode SET DEFAULT '${COMMISSION_PRICING_MODE_INCLUDED}'`
    );
    expect(up).toContain('ALTER TABLE public.business_locations');
    expect(up).not.toMatch(/UPDATE\s+public\.business_locations/i);
    expect(up).not.toContain('ALTER TABLE public.orders');
    expect(down).toContain(
      `ALTER COLUMN commission_pricing_mode SET DEFAULT '${COMMISSION_PRICING_MODE_ADDED}'`
    );
    expect(down).not.toMatch(/UPDATE\s+public\.business_locations/i);
  });
});
