import { readFileSync } from 'fs';
import { join } from 'path';
import { COMMISSION_FORMULA } from './order-pricing.util';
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
});
