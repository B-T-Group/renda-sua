import { readFileSync } from 'fs';
import { join } from 'path';

const dir = join(
  __dirname,
  '../../../hasura/migrations/Rendasua/20261214030000_order_tax_pickup_switch_adjustment'
);

describe('order_tax_pickup_switch_adjustment migration', () => {
  const up = readFileSync(join(dir, 'up.sql'), 'utf8');
  const down = readFileSync(join(dir, 'down.sql'), 'utf8');

  it('adds two nullable, check-guarded columns without a default or rewrite', () => {
    expect(up).toContain('ADD COLUMN IF NOT EXISTS pickup_switch_adjustment_minor bigint');
    expect(up).toContain('ADD COLUMN IF NOT EXISTS pickup_switch_tax_adjustment_minor bigint');
    const sql = up.replace(/--.*$/gm, '');
    expect(sql).not.toMatch(/NOT NULL|DEFAULT/i);
    expect(up).toContain("lock_timeout = '5s'");
  });

  it('down drops exactly those columns', () => {
    expect(down).toContain('DROP COLUMN IF EXISTS pickup_switch_adjustment_minor');
    expect(down).toContain('DROP COLUMN IF EXISTS pickup_switch_tax_adjustment_minor');
  });
});
