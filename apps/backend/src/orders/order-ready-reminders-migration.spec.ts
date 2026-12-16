import { readFileSync } from 'fs';
import { join } from 'path';
import { ORDER_READY_REMINDERS_PKEY } from './order-ready-reminder.service';

const root = join(__dirname, '../../../hasura');
const dir = join(root, 'migrations/Rendasua/20261206090000_order_ready_reminders');
const up = readFileSync(join(dir, 'up.sql'), 'utf8');
const down = readFileSync(join(dir, 'down.sql'), 'utf8');
const tables = join(root, 'metadata/databases/Rendasua/tables');
const code = (sql: string) => sql.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ');

describe('20261206090000_order_ready_reminders', () => {
  it('sets a LOCAL 5 s lock_timeout before any other statement', () => {
    expect(code(up).trim().split(';')[0].trim()).toBe("SET LOCAL lock_timeout = '5s'");
  });

  it('keys the reminder on order, kind and pickup instant, under the constraint the claim names', () => {
    expect(code(up)).toContain(
      `CONSTRAINT ${ORDER_READY_REMINDERS_PKEY} PRIMARY KEY (order_id, kind, pickup_at)`
    );
  });

  it('only allows the 30 and 15 minute reminders and goes away with the order', () => {
    expect(code(up)).toContain('CHECK (kind IN (15, 30))');
    expect(code(up)).toContain('REFERENCES public.orders (id) ON DELETE CASCADE');
  });

  it('adds no extra index: the primary key is the only lookup', () => {
    expect(code(up)).not.toMatch(/CREATE (UNIQUE )?INDEX/);
  });

  it('down drops the table', () => {
    expect(code(down)).toContain('DROP TABLE IF EXISTS public.order_ready_reminders');
  });

  it('is tracked with no role permissions (backend writes only)', () => {
    expect(readFileSync(join(tables, 'tables.yaml'), 'utf8')).toContain(
      '- "!include public_order_ready_reminders.yaml"'
    );
    const meta = readFileSync(join(tables, 'public_order_ready_reminders.yaml'), 'utf8');
    expect(meta).toContain('name: order_ready_reminders');
    expect(meta).not.toMatch(/_permissions/);
  });
});
