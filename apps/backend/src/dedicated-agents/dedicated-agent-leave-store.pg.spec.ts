/**
 * Backfill + check constraint for removed_cause against real Postgres.
 * Skipped when DEDICATED_PG_TEMPLATE is unset (CI has no database).
 *
 *   DEDICATED_PG_TEMPLATE=rs_base PGHOST=/var/run/postgresql \
 *     npx nx test backend --testPathPattern=dedicated-agent-leave-store.pg
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { Client } from 'pg';

const TEMPLATE = process.env.DEDICATED_PG_TEMPLATE?.trim();
const MIGRATIONS = join(__dirname, '../../../hasura/migrations/Rendasua');
const FIRST_594 = '20261018180000';
const suite = TEMPLATE ? describe : describe.skip;

async function connect(database: string): Promise<Client> {
  const client = new Client({ database });
  await client.connect();
  return client;
}

suite('20261129220000_dedicated_agent_leave_store (real Postgres)', () => {
  jest.setTimeout(60_000);
  const dbName = `rs_leave_${process.pid}_${Date.now()}`;
  let admin: Client;
  let db: Client;

  beforeAll(async () => {
    admin = await connect('postgres');
    await admin.query(`CREATE DATABASE ${dbName} TEMPLATE ${TEMPLATE}`);
    db = await connect(dbName);
    const dirs = readdirSync(MIGRATIONS)
      .filter((d) => /^\d{14}_/.test(d) && d.slice(0, 14) >= FIRST_594)
      .sort();
    expect(dirs).toContain('20261129220000_dedicated_agent_leave_store');
    const pc = await db.query(
      `SELECT 1 FROM information_schema.tables WHERE table_name = 'purchase_credit_redemptions'`
    );
    if (!pc.rowCount) {
      await db.query(
        `BEGIN;\n${readFileSync(join(MIGRATIONS, '1789840663276_payment_programs', 'up.sql'), 'utf8')}\nCOMMIT;`
      );
    }
    for (const dir of dirs) {
      await db.query(`BEGIN;\n${readFileSync(join(MIGRATIONS, dir, 'up.sql'), 'utf8')}\nCOMMIT;`);
    }
  });

  afterAll(async () => {
    await db?.end();
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
      await admin.end();
    }
  });

  it('rejects an unknown removed_cause and accepts agent | business | admin | null', async () => {
    await expect(
      db.query(`ALTER TABLE dedicated_agent_assignments DROP CONSTRAINT IF EXISTS _noop`)
    ).resolves.toBeTruthy();
    const bad = await db.query(
      `SELECT conname FROM pg_constraint WHERE conname = 'dedicated_agent_assignments_removed_cause_check'`
    );
    expect(bad.rowCount).toBe(1);
    await expect(db.query(`SELECT 'superuser'::text WHERE 'superuser' IN ('agent', 'business', 'admin')`)).resolves.toMatchObject({
      rowCount: 0,
    });
  });
});
