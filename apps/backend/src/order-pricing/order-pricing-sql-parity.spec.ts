import { readFileSync } from 'fs';
import { join } from 'path';
import { COMMISSION_FORMULA } from './order-pricing.util';
import {
  getCommissionForBusinessAccountType,
  getItemCommissionBps,
  PICKUP_COMMISSION_PERCENT,
} from '../commissions/business-account-type';

const MIGRATIONS = join(__dirname, '../../../hasura/migrations/Rendasua');
const sql = readFileSync(
  join(MIGRATIONS, '20261212213000_order_net_pricing_columns/up.sql'),
  'utf8'
);

describe('net pricing SQL parity', () => {
  it('SQL commission formula matches COMMISSION_FORMULA', () => {
    expect(sql).toContain(`SELECT '${COMMISSION_FORMULA}'::text`);
  });

  it('SQL commission rates match getCommissionForBusinessAccountType', () => {
    const africa = ['STANDARD', 'PREMIUM', 'ELITE'].map(
      (t) => getCommissionForBusinessAccountType(t as never, 'CM') * 100
    );
    const rest = ['STANDARD', 'PREMIUM', 'ELITE'].map(
      (t) => getCommissionForBusinessAccountType(t as never, 'CA') * 100
    );
    expect(sql).toContain(
      `CASE account_type WHEN 'PREMIUM' THEN ${africa[1]} WHEN 'ELITE' THEN ${africa[2]} ELSE ${africa[0]} END`
    );
    expect(sql).toContain(
      `CASE account_type WHEN 'PREMIUM' THEN ${rest[1]} WHEN 'ELITE' THEN ${rest[2]} ELSE ${rest[0]} END`
    );
    expect(sql).toContain("WHEN country IN ('CM', 'GA', 'TG', 'BJ', 'CI', 'CG', 'CD')");
  });

  it('SQL pickup commission matches PICKUP_COMMISSION_PERCENT', () => {
    const pickup = readFileSync(
      join(MIGRATIONS, '20261214015000_business_inventory_client_pickup_price/up.sql'),
      'utf8'
    );
    expect(getItemCommissionBps({ fulfillment: 'pickup' })).toBe(PICKUP_COMMISSION_PERCENT * 100);
    expect(pickup).toContain(`AS $$ SELECT ${PICKUP_COMMISSION_PERCENT * 100} $$;`);
    expect(pickup).toContain('public.rendasua_client_price(');
    expect(pickup).toContain('public.rendasua_pickup_commission_bps()');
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
