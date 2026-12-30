/**
 * Referral bounty money flow against real Postgres, on a minimal fixture.
 *   REFERRAL_BOUNTY_PG=1 PGHOST=... npx jest -c apps/backend/jest.config.ts referral-bounty.pg
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { Client, Pool } from 'pg';
import { ReferralBountyEngine } from './referral-bounty.engine';
import { ReferralBountyNotifier } from './referral-bounty.notifier';
import { DEFAULT_PUSH_COPY, type CampaignInput } from './referral-bounty.policy';
import { ReferralBountyService } from './referral-bounty.service';

const suite = process.env.REFERRAL_BOUNTY_PG === '1' ? describe : describe.skip;
const MIG = join(__dirname, '../../../hasura/migrations/Rendasua/20261229230000_referral_bounty_campaigns');

const FIXTURE = `
CREATE TYPE currency_enum AS ENUM ('XAF', 'XOF', 'CAD');
CREATE TABLE country_onboarding_configs (country_code char(2) PRIMARY KEY, country_name text, country_aliases text[],
  default_currency text, timezone text, payment_rail text, launch_status text, verification_flow text);
INSERT INTO country_onboarding_configs VALUES ('CM','Cameroon','{CAMEROON}','XAF','Africa/Douala','mobile_money','live','national_id'),
  ('CA','Canada','{CANADA}','CAD','America/Toronto','stripe','live','stripe_connect');
CREATE TABLE users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), first_name text DEFAULT 'Amina', last_name text,
  email text, phone_number varchar, preferred_language varchar DEFAULT 'fr', account_status text DEFAULT 'active',
  deleted_at timestamptz, country text DEFAULT 'CM', referral_code text DEFAULT substr(md5(random()::text), 1, 6));
CREATE TABLE agents (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid UNIQUE, status varchar DEFAULT 'active',
  agent_code text, mobile_payment_phone_id uuid);
CREATE TABLE businesses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid UNIQUE, name text DEFAULT 'Shop',
  created_at timestamptz DEFAULT now(), referred_by_agent_id uuid, referred_by_business_id uuid, referral_applied_at timestamptz,
  lifecycle_status text DEFAULT 'active', -- No ID on file: is_verified stays false and there is no uploads table.
  is_verified bool DEFAULT false, is_admin bool DEFAULT false, business_code text);
CREATE TABLE addresses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), country varchar, status text DEFAULT 'active', is_primary bool DEFAULT true);
CREATE TABLE business_addresses (business_id uuid, address_id uuid);
CREATE TABLE agent_addresses (agent_id uuid, address_id uuid);
CREATE TABLE business_locations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid, address_id uuid, phone text,
  is_active bool DEFAULT true, is_primary bool DEFAULT true, mobile_payment_phone_id uuid);
CREATE TABLE location_delegations (user_id uuid, business_location_id uuid, status text DEFAULT 'active');
CREATE TABLE user_mobile_payment_phones (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, phone_e164 text,
  is_verified bool DEFAULT true, is_default bool DEFAULT false, verified_at timestamptz DEFAULT now());
CREATE TABLE items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid, status text DEFAULT 'active',
  is_active bool DEFAULT true, moderation_status text DEFAULT 'approved');
CREATE TABLE item_images (item_id uuid, image_url text DEFAULT 'https://img', is_active bool DEFAULT true, status text DEFAULT 'assigned');
CREATE TABLE accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, currency currency_enum,
  available_balance numeric DEFAULT 0, withheld_balance numeric DEFAULT 0, is_active bool DEFAULT true,
  business_location_id uuid, created_at timestamptz DEFAULT now());
CREATE UNIQUE INDEX ON accounts (user_id, currency) WHERE business_location_id IS NULL;
CREATE TABLE mobile_payment_transactions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entity_id text, account_id uuid,
  transaction_type text DEFAULT 'GIVE_CHANGE', status varchar DEFAULT 'pending', created_at timestamptz DEFAULT now());
ALTER TABLE businesses ADD COLUMN main_interest text DEFAULT 'sell_items', ADD COLUMN is_storefront_visible bool DEFAULT true,
  ADD COLUMN referral_code_used text, ADD COLUMN merchant_agreement_accepted_at timestamptz;
ALTER TABLE addresses ADD COLUMN city text;
ALTER TABLE business_locations ADD COLUMN logo_url text, ADD COLUMN is_restaurant bool DEFAULT false, ADD COLUMN cuisine_label text,
  ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN commission_pricing_mode text DEFAULT 'included_in_price';
ALTER TABLE items ADD COLUMN name text DEFAULT 'Item', ADD COLUMN price numeric DEFAULT 2000, ADD COLUMN currency text DEFAULT 'XAF',
  ADD COLUMN created_at timestamptz DEFAULT clock_timestamp(), ADD COLUMN item_sub_category_id int;
ALTER TABLE item_images ADD COLUMN id uuid DEFAULT gen_random_uuid(), ADD COLUMN image_type text DEFAULT 'main',
  ADD COLUMN display_order int DEFAULT 0, ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN active_version text DEFAULT 'original',
  ADD COLUMN original_image_url text;
CREATE TABLE item_categories (id int PRIMARY KEY, name text);
CREATE TABLE item_sub_categories (id int PRIMARY KEY, item_category_id int);
INSERT INTO item_categories VALUES (1, 'Fashion');
INSERT INTO item_sub_categories VALUES (1, 1);
CREATE TABLE business_contracts (business_id uuid, status text, signed_at timestamptz, invalidated_at timestamptz);
CREATE TABLE business_inventory (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_location_id uuid, item_id uuid,
  selling_price numeric, is_active bool DEFAULT true, legacy_client_price numeric, legacy_commission_bps int);
CREATE FUNCTION rendasua_item_commission_bps(uuid) RETURNS int LANGUAGE sql AS 'SELECT 700';
CREATE FUNCTION business_inventory_commission_bps(business_inventory) RETURNS int LANGUAGE sql AS 'SELECT 700';
CREATE TABLE message_types (id text PRIMARY KEY, comment text);
CREATE TABLE user_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, entity_type text, entity_id uuid,
  message text, message_type text REFERENCES message_types(id), message_payload jsonb, is_immutable bool,
  notice_idempotency_key text UNIQUE);
`;

suite('referral bounties (real Postgres)', () => {
  jest.setTimeout(60_000);
  const dbName = `rs_bounty_${process.pid}_${Date.now()}`;
  let admin: Client;
  let pool: Pool;
  let engine: ReferralBountyEngine;
  let notifier: ReferralBountyNotifier;
  let service: ReferralBountyService;
  let ledger: Map<string, any>;
  let payout: jest.Mock;
  let notify: jest.Mock;
  let actor: string;
  let seq = 0;
  const q = async (t: string, p?: unknown[]) => (await pool.query(t, p as any[])).rows;
  const one = async (t: string, p?: unknown[]) => (await q(t, p))[0];
  const phone = () => `+2376${String(10_000_000 + ++seq)}`;

  beforeAll(async () => {
    admin = new Client({ database: 'postgres' });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${dbName}`);
    pool = new Pool({ database: dbName, max: 8 });
    pool.on('error', () => undefined);
    await q(FIXTURE);
    await q(readFileSync(join(MIG, 'up.sql'), 'utf8'));
    await q(readFileSync(join(MIG, 'down.sql'), 'utf8'));
    await q(readFileSync(join(MIG, 'up.sql'), 'utf8'));
    const reasons = join(MIG, '../20261230010000_referral_bounty_rejection_reasons');
    await q(readFileSync(join(reasons, 'up.sql'), 'utf8'));
    await q(readFileSync(join(reasons, 'down.sql'), 'utf8'));
    await q(readFileSync(join(reasons, 'up.sql'), 'utf8'));
  });
  afterEach(() => new Promise((r) => setTimeout(r, 100)));
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
    await admin.end();
  });

  const user = async (p = phone(), lang = 'fr') =>
    (await one('INSERT INTO users (phone_number, preferred_language) VALUES ($1, $2) RETURNING id', [p, lang])).id as string;
  const agent = async (p = phone(), lang = 'fr') => {
    const userId = await user(p, lang);
    const { id } = await one('INSERT INTO agents (user_id) VALUES ($1) RETURNING id', [userId]);
    await q('INSERT INTO user_mobile_payment_phones (user_id, phone_e164) VALUES ($1, $2)', [userId, p]);
    return { userId, id };
  };
  const business = async (ref: { agent?: string; business?: string } = {}, p = phone(), items = 5) => {
    const userId = await user(p);
    const { id } = await one(
      'INSERT INTO businesses (user_id, referred_by_agent_id, referred_by_business_id) VALUES ($1, $2, $3) RETURNING id',
      [userId, ref.agent ?? null, ref.business ?? null]
    );
    if (ref.agent || ref.business) {
      await q(`INSERT INTO referral_bounty_reviews (campaign_id, business_id, status)
        SELECT id, $1, 'approved' FROM referral_bounty_campaigns WHERE status = 'launched'`, [id]);
    }
    await q(
      `WITH i AS (INSERT INTO items (business_id) SELECT $1 FROM generate_series(1, $2::int) RETURNING id)
       INSERT INTO item_images (item_id) SELECT id FROM i`,
      [id, items]
    );
    return { userId, id };
  };
  const input = (o: Partial<CampaignInput> = {}): CampaignInput => ({
    name: 'Push', countryCode: 'CM', personas: ['agent', 'business'], bountyAmount: 5000, budgetAmount: 50000,
    minItems: 5, maxBountiesPerReferrer: null, whatsappEnabled: true,
    startsAt: new Date(Date.now() - 60_000).toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString(),
    ...DEFAULT_PUSH_COPY, ...o,
  });
  const launch = async (o: Partial<CampaignInput> = {}) => {
    const c = await service.create(input(o), actor);
    await service.launch(c.id, actor);
    await q(`UPDATE referral_bounty_campaigns SET starts_at = now() - interval '1 hour' WHERE id = $1`, [c.id]);
    return c.id;
  };
  const bounties = () => q('SELECT * FROM referral_bounties ORDER BY created_at');

  beforeEach(async () => {
    await q(`TRUNCATE referral_bounty_notifications, referral_bounties, referral_bounty_campaigns, users, agents, businesses,
      business_locations, location_delegations, user_mobile_payment_phones, items, item_images,
      accounts, mobile_payment_transactions, user_messages, business_inventory, business_contracts, addresses CASCADE`);
    actor = await user();
    const hq = await one(`INSERT INTO users (email) VALUES ('hq@rendasua.com') RETURNING id`);
    await q(`INSERT INTO accounts (user_id, currency) VALUES ($1, 'XAF')`, [hq.id]);
    ledger = new Map();
    const db: any = {
      query: q,
      transaction: async (fn: any) => {
        const cl = await pool.connect();
        try {
          await cl.query('BEGIN');
          const r = await fn(async (t: string, p: any[]) => (await cl.query(t, p)).rows);
          await cl.query('COMMIT');
          return r;
        } catch (e) {
          await cl.query('ROLLBACK');
          throw e;
        } finally {
          cl.release();
        }
      },
    };
    const accounts: any = {
      registerTransaction: async (r: any) => {
        if (ledger.has(r.idempotencyKey)) return { success: true, alreadyExists: true };
        ledger.set(r.idempotencyKey, r);
        return { success: true };
      },
      getWithdrawalConfig: async () => ({ requirePin: false }),
    };
    payout = jest.fn(async (p: any) => {
      const tx = await one('INSERT INTO mobile_payment_transactions (entity_id, account_id) VALUES ($1, $2) RETURNING id', [p.entityId, p.accountId]);
      return { success: true, data: { transactionId: tx.id } };
    });
    notify = jest.fn(async (r: any) => ({ attempts: Object.keys(r.channels).map((channel) => ({ channel, status: 'sent' })) }));
    const links: any = { custom: (a: string, w: string) => ({ universal: `https://rendasua.com/app/${a}`, path: w }) };
    notifier = new ReferralBountyNotifier(db, { notify } as any, links);
    engine = new ReferralBountyEngine(db, accounts, { executeGiveChangePayout: payout } as any, notifier, { resolveProviderFromRequest: async () => 'freemopay' } as any);
    service = new ReferralBountyService(db, engine, notifier, { getProviderForCountry: async () => 'freemopay' } as any);
  });

  it('never overspends under concurrent approvals and ends early', async () => {
    const id = await launch({ budgetAmount: 12000 });
    const a = await agent();
    const list = await Promise.all([1, 2, 3, 4, 5].map(() => business({ agent: a.id })));
    const out = await Promise.all([...list, ...list].map((b) => engine.reserve(id, b.id)));
    expect(out.filter((o) => o === 'reserved')).toHaveLength(2);
    const c = await one('SELECT * FROM referral_bounty_campaigns');
    expect(Number(c.committed_amount)).toBe(10000);
    expect(c.end_reason).toBe('budget_exhausted');
    expect((await service.forUser(id, a.userId)).campaign).toMatchObject({ state: 'ended', endReason: 'budget_exhausted' });
  });

  it('pays once even when settlement races and replays', async () => {
    const id = await launch();
    const a = await agent();
    const b = await business({ agent: a.id });
    await engine.reserve(id, b.id);
    const [row] = await bounties();
    await Promise.all([engine.settle(row.id), engine.settle(row.id), engine.settle(row.id)]);
    expect(payout).toHaveBeenCalledTimes(1);
    expect(payout.mock.calls[0][0].provider).toBe('freemopay');
    expect(ledger.size).toBe(2);
    await q(`UPDATE mobile_payment_transactions SET status = 'success'`);
    await engine.settle(row.id);
    await engine.settle(row.id);
    expect((await bounties())[0].status).toBe('paid');
    expect(payout).toHaveBeenCalledTimes(1);
  });

  it('does not resend after a crash mid-payout, and leaves funds in the wallet on failure', async () => {
    const id = await launch();
    const a = await agent();
    await engine.reserve(id, (await business({ agent: a.id })).id);
    payout.mockRejectedValueOnce(new Error('boom'));
    await engine.settleOpen();
    await engine.settleOpen();
    expect(payout).toHaveBeenCalledTimes(1);
    await q(`UPDATE referral_bounties SET payout_started_at = now() - interval '1 hour'`);
    await engine.settleOpen();
    expect(await bounties()).toMatchObject([{ status: 'wallet', payout_note: 'payout_not_started' }]);
    expect(payout).toHaveBeenCalledTimes(1);
  });

  it('enforces steps, window, cap and fraud rules', async () => {
    const id = await launch({ maxBountiesPerReferrer: 1 });
    const p = phone();
    const a = await agent(p);
    expect(await engine.reserve(id, (await business({ agent: a.id }, p.slice(4))).id)).toBe('not_qualified');
    expect(await engine.reserve(id, (await business({ agent: a.id }, phone(), 4)).id)).toBe('not_qualified');
    const noImg = await business({ agent: a.id });
    await q('UPDATE item_images SET is_active = false WHERE item_id IN (SELECT id FROM items WHERE business_id = $1)', [noImg.id]);
    expect(await engine.reserve(id, noImg.id)).toBe('not_qualified');
    const early = await business({ agent: a.id });
    await q(`UPDATE businesses SET created_at = now() - interval '2 hours' WHERE id = $1`, [early.id]);
    expect(await engine.reserve(id, early.id)).toBe('not_qualified');
    const unsigned = await business({ agent: a.id });
    await q(`UPDATE businesses SET lifecycle_status = 'created' WHERE id = $1`, [unsigned.id]);
    expect(await engine.reserve(id, unsigned.id)).toBe('not_qualified');
    const shared = phone();
    const ok = await business({ agent: a.id }, shared);
    expect(await engine.reserve(id, ok.id)).toBe('reserved');
    expect(await engine.reserve(id, (await business({ agent: a.id })).id)).toBe('referrer_cap');
    const other = await agent();
    expect(await engine.reserve(id, (await business({ agent: other.id }, shared)).id)).toBe('not_qualified');
    await service.stop(id);
    const next = await launch();
    expect(await engine.reserve(next, ok.id)).toBe('duplicate');
    await q(`UPDATE referral_bounty_campaigns SET ends_at = now() - interval '1 second' WHERE id = $1`, [next]);
    expect(await engine.reserve(next, (await business({ agent: other.id })).id)).toBe('closed');
  });

  it('supports business referrers, blocks linked accounts and requires review', async () => {
    const id = await launch({ personas: ['business'] });
    const a = await agent();
    expect(await engine.reserve(id, (await business({ agent: a.id })).id)).toBe('not_qualified');
    const ref = await business();
    const loc = await one('INSERT INTO business_locations (business_id) VALUES ($1) RETURNING id', [ref.id]);
    const wallet = await one(`INSERT INTO accounts (user_id, currency, business_location_id) VALUES ($1, 'XAF', $2) RETURNING id`, [ref.userId, loc.id]);
    const linked = await business({ business: ref.id });
    await q('INSERT INTO location_delegations (user_id, business_location_id) VALUES ($1, $2)', [linked.userId, loc.id]);
    await expect(service.review(id, linked.id, true, undefined, actor)).rejects.toThrow('self_referral');
    const b = await business({ business: ref.id });
    await q('DELETE FROM referral_bounty_reviews WHERE business_id = $1', [b.id]);
    expect(await engine.reserve(id, b.id)).toBe('not_qualified');
    expect(await engine.qualifyCampaign(await one('SELECT * FROM referral_bounty_campaigns'))).toBe(0);
    await expect(service.review(id, b.id, true, undefined, ref.userId)).rejects.toThrow('own referral');
    const no = await business({ business: ref.id });
    await q('DELETE FROM referral_bounty_reviews WHERE business_id = $1', [no.id]);
    expect(await service.review(id, no.id, false, 'Unclear photos', actor)).toEqual({ outcome: 'rejected' });
    expect((await service.forUser(id, ref.userId)).referrals.find((r) => r.businessId === no.id))
      .toMatchObject({ stage: 'ineligible', reason: 'rejected', rejectionReason: 'Unclear photos', rejectionCodes: [], rejectionNote: 'Unclear photos' });
    await expect(service.review(id, no.id, true, undefined, actor)).rejects.toThrow('already rejected');
    expect(await service.review(id, b.id, true, undefined, actor)).toEqual({ outcome: 'reserved' });
    await new Promise((r) => setTimeout(r, 300));
    await engine.settleOpen();
    expect(await bounties()).toMatchObject([
      { referrer_persona: 'business', referrer_business_id: ref.id, account_id: wallet.id, status: 'wallet', payout_note: 'no_verified_phone' },
    ]);
    expect((await service.active(a.userId)).campaign).toBeNull();
    expect((await service.active(ref.userId)).campaign).toMatchObject({ id, persona: 'business' });
    await expect(service.forUser(id, a.userId)).rejects.toThrow('Campaign not found');
    const d = await service.detail(id);
    expect(d.referrals).toHaveLength(3);
  });

  it('stores quick rejection reasons and tells only the referrer', async () => {
    const id = await launch();
    const a = await agent(phone(), 'fr');
    const b = await business({ agent: a.id });
    await q('DELETE FROM referral_bounty_reviews WHERE business_id = $1', [b.id]);
    await expect(service.review(id, b.id, false, '  ', actor, [])).rejects.toThrow('reason is required');
    const out = await Promise.allSettled([1, 2].map(() =>
      service.review(id, b.id, false, 'Voir la photo 2', actor, ['prices_off', 'images_blurry', 'images_blurry'])));
    expect(out.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 200));
    const row = await one('SELECT * FROM referral_bounty_reviews WHERE business_id = $1', [b.id]);
    expect(row).toMatchObject({ status: 'rejected', rejection_codes: ['images_blurry', 'prices_off'], rejection_note: 'Voir la photo 2', reviewed_by_user_id: actor });
    expect(row.rejection_reason).toContain('Images floues');
    const sent = notify.mock.calls.map((c) => c[0]).filter((r) => r.type === 'referral_bounty.rejected');
    expect(sent).toHaveLength(1);
    expect(sent[0].recipientUserId).toBe(a.userId);
    expect(sent[0].channels.push.body).toContain('Images floues');
    expect(await q(`SELECT user_id FROM user_messages WHERE message_type = 'REFERRAL_BOUNTY_REJECTED'`)).toEqual([{ user_id: a.userId }]);
    const expected = { rejectionCodes: ['images_blurry', 'prices_off'], rejectionNote: 'Voir la photo 2' };
    expect((await service.detail(id)).referrals[0]).toMatchObject(expected);
    expect((await service.forUser(id, a.userId)).referrals[0]).toMatchObject(expected);
    expect((await service.reviewDetail(id, b.id)).review).toMatchObject({ status: 'rejected', reviewerName: 'Amina', ...expected });
    await service.stop(id);
    expect((await service.history(a.userId)).campaigns[0].referrals[0]).toMatchObject(expected);
  });

  it('loads business details and priced items for review', async () => {
    const id = await launch();
    const a = await agent();
    const b = await business({ agent: a.id }, phone(), 22);
    await q(`UPDATE businesses SET referral_code_used = 'ABC123', merchant_agreement_accepted_at = now() WHERE id = $1`, [b.id]);
    await q('UPDATE items SET item_sub_category_id = 1');
    const ad = await one(`INSERT INTO addresses (country, city) VALUES ('CM', 'Douala') RETURNING id`);
    const loc = await one(`INSERT INTO business_locations (business_id, address_id, logo_url) VALUES ($1, $2, 'https://logo') RETURNING id`, [b.id, ad.id]);
    const first = await one('SELECT id FROM items WHERE business_id = $1 ORDER BY created_at, id LIMIT 1', [b.id]);
    await q('INSERT INTO business_inventory (business_location_id, item_id, selling_price) VALUES ($1, $2, 1000)', [loc.id, first.id]);
    await q(`INSERT INTO item_images (item_id, image_url, image_type, active_version, original_image_url) VALUES ($1, 'https://clean', 'gallery', 'enhanced', 'https://raw')`, [first.id]);
    const d = await service.reviewDetail(id, b.id);
    expect(d.business).toMatchObject({ logoUrl: 'https://logo', city: 'Douala', country: 'CM', categories: ['Fashion'], contractSigned: true, storeId: loc.id });
    expect(d.business.contractSignedAt).toBeTruthy();
    expect(d.referrer).toMatchObject({ name: 'Amina', persona: 'agent', code: 'ABC123' });
    expect(d).toMatchObject({ totalItems: 22, approvedItems: 22, nextOffset: 20 });
    expect(d.items).toHaveLength(20);
    expect(d.items[0]).toMatchObject({ id: first.id, clientPrice: 1000, netPrice: 930, imageCount: 2, moderationStatus: 'approved' });
    expect(d.items[0].images.map((i) => [i.url, i.uploadedUrl])).toEqual([['https://img', null], ['https://clean', 'https://raw']]);
    expect(d.items[1]).toMatchObject({ clientPrice: 2000, netPrice: 1860 });
    await q(`UPDATE business_locations SET commission_pricing_mode = 'added_to_price'`);
    expect((await service.reviewDetail(id, b.id)).items[0]).toMatchObject({ clientPrice: 1070, netPrice: 1000 });
    const more = await service.reviewItems(id, b.id, '20');
    expect(more.items).toHaveLength(2);
    expect(more.nextOffset).toBeNull();
    await expect(service.reviewDetail(id, (await business()).id)).rejects.toThrow('Referral not found');
  });

  it('announces once per user in their language and persona', async () => {
    const a = await agent(phone(), 'en');
    const b = await business();
    const id = await launch();
    await Promise.all([notifier.announce(id), notifier.announce(id)]);
    await notifier.announce(id);
    expect(notify).toHaveBeenCalledTimes(2);
    const to = (u: string) => notify.mock.calls.map((c) => c[0]).find((r) => r.recipientUserId === u);
    expect(to(a.userId).channels.push.title).toContain('Earn 5,000');
    expect(to(a.userId).channels.push.data).toMatchObject({ actionType: 'app_upgrade', referralBountyPath: `referral-bonus/${id}` });
    expect(to(b.userId).channels.push.title).toContain('Gagnez');
    expect(to(b.userId).channels.whatsapp).toMatchObject({
      templateKey: 'referral_bounty_launch_business',
      ctaUrl: `https://rendasua.com/app/business-referral-bonus/${id}`,
    });
    expect(await service.audience('CM', ['agent', 'business'])).toEqual({ agents: 1, businesses: 1, total: 2 });
  });

  it('freezes terms after launch and allows one live campaign per market', async () => {
    const id = await launch();
    await expect(service.update(id, input())).rejects.toThrow('Only draft');
    const second = await service.create(input(), actor);
    await service.update(second.id, input({ name: 'Renamed' }));
    await expect(service.launch(second.id, actor)).rejects.toThrow('already launched');
    await service.remove(second.id);
    await expect(service.create(input({ countryCode: 'CA' }), actor)).rejects.toThrow('Mobile Money');
  });
it('returns only the caller’s history, with outcomes and payout status', async () => {
    const a = await agent();
    const other = await agent();
    const biz = await business();
    const idle = await agent();
    const id = await launch();
    await notifier.announce(id);

    const paid = await business({ agent: a.id });
    const failed = await business({ agent: a.id });
    const pending = await business({ agent: a.id });
    const rejected = await business({ agent: a.id });
    const missed = await business({ agent: a.id }, phone(), 2);
    const theirs = await business({ agent: other.id });
    const viaBiz = await business({ business: biz.id });
    await q('DELETE FROM referral_bounty_reviews WHERE business_id = $1', [rejected.id]);
    await service.review(id, rejected.id, false, 'Fake shop', actor);
    for (const b of [paid, failed, theirs, viaBiz]) await engine.reserve(id, b.id);
    await engine.settleOpen();
    await q(`UPDATE mobile_payment_transactions t SET status = CASE WHEN x.business_id = $1 THEN 'failed' ELSE 'success' END
      FROM referral_bounties x WHERE x.id::text = t.entity_id`, [failed.id]);
    await engine.settleOpen();
    await engine.reserve(id, pending.id);

    const during = await service.history(a.userId);
    expect(during.live).toMatchObject({ id, persona: 'agent' });
    expect(during.campaigns).toEqual([]);

    await service.stop(id);
    await business({ agent: a.id }); // after the early stop
    await service.create(input(), actor); // drafts never show

    const h = await service.history(a.userId);
    expect(h.referralCode).toBeTruthy();
    expect(h.live).toBeNull();
    expect(h.campaigns).toHaveLength(1);
    const [c] = h.campaigns;
    expect(c).toMatchObject({ earnedCount: 3, earnedAmount: 15000, hasMoreReferrals: false, campaign: { id, state: 'ended', endReason: 'stopped' } });
    expect(c.campaign).not.toHaveProperty('budget');
    const by = Object.fromEntries(c.referrals.map((r) => [r.businessId, r]));
    expect(Object.keys(by).sort()).toEqual([paid, failed, pending, rejected, missed].map((b) => b.id).sort());
    expect(by[paid.id]).toMatchObject({ outcome: 'approved', payoutStatus: 'paid' });
    expect(by[paid.id].payoutPhone).toMatch(/^•••• \d{4}$/);
    expect(by[failed.id]).toMatchObject({ outcome: 'approved', payoutStatus: 'failed', payoutPhone: null });
    expect(by[pending.id]).toMatchObject({ outcome: 'approved', payoutStatus: 'processing' });
    expect(by[rejected.id]).toMatchObject({ outcome: 'rejected', rejectionReason: 'Fake shop', payoutStatus: null });
    expect(by[missed.id]).toMatchObject({ outcome: 'missed', contractSigned: true, itemsDone: false, approvedItems: 2 });

    const o = await service.history(other.userId);
    expect(o.campaigns[0].referrals.map((r) => r.businessId)).toEqual([theirs.id]);
    const hb = await service.history(biz.userId);
    expect(hb.campaigns[0].campaign.persona).toBe('business');
    expect(hb.campaigns[0].referrals).toMatchObject([{ businessId: viaBiz.id, payoutStatus: 'wallet' }]);
    expect((await service.history(idle.userId)).campaigns).toEqual([]);
    expect(await service.history(await user())).toMatchObject({ referralCode: null, persona: null, campaigns: [] });

    // An earned bonus survives deactivation and reattribution.
    await q(`UPDATE agents SET status = 'inactive' WHERE id = $1`, [other.id]);
    await q('UPDATE businesses SET referred_by_agent_id = NULL WHERE id = $1', [theirs.id]);
    expect((await service.history(other.userId)).campaigns[0].referrals).toMatchObject([{ businessId: theirs.id, payoutStatus: 'paid' }]);
  });

  it('pages through ended campaigns and skips ones that did not target the caller', async () => {
    const a = await agent();
    const biz = await business();
    const ids: string[] = [];
    for (const days of [30, 20, 10]) {
      const id = await launch({ personas: ['agent'] });
      const b = await business({ agent: a.id }, phone(), 0);
      const bb = await business({ business: biz.id }, phone(), 0);
      await q(`UPDATE businesses SET created_at = now() - make_interval(days => $2::int) WHERE id = ANY ($1::uuid[])`, [[b.id, bb.id], days]);
      await q(`UPDATE referral_bounty_campaigns SET starts_at = now() - make_interval(days => $2::int + 1),
        ends_at = now() - make_interval(days => $2::int - 1), status = $3 WHERE id = $1`, [id, days, days === 10 ? 'launched' : 'ended']);
      ids.unshift(id);
    }
    const first = await service.history(a.userId, '2');
    expect(first.campaigns.map((c) => c.campaign.id)).toEqual(ids.slice(0, 2));
    expect(first.campaigns[0].campaign).toMatchObject({ state: 'ended', endReason: 'expired' });
    expect(first.nextOffset).toBe(2);
    const second = await service.history(a.userId, '2', '2');
    expect(second.campaigns.map((c) => c.campaign.id)).toEqual(ids.slice(2));
    expect(second.nextOffset).toBeNull();
    expect((await service.history(biz.userId)).campaigns).toEqual([]);
  });

  it('does not keep an approval when the bonus cannot be reserved', async () => {
    const id = await launch({ maxBountiesPerReferrer: 1 });
    const a = await agent();
    const first = await business({ agent: a.id });
    expect(await engine.reserve(id, first.id)).toBe('reserved');
    const second = await business({ agent: a.id });
    await q('DELETE FROM referral_bounty_reviews WHERE business_id = $1', [second.id]);
    expect(await service.review(id, second.id, true, undefined, actor)).toEqual({ outcome: 'referrer_cap' });
    expect(await q('SELECT status FROM referral_bounty_reviews WHERE business_id = $1', [second.id])).toEqual([]);
    expect(await q('SELECT 1 FROM referral_bounties WHERE business_id = $1', [second.id])).toEqual([]);
  });

  it('does not approve two referrals past the last budget slot', async () => {
    const id = await launch({ budgetAmount: 5000 });
    const a = await agent();
    const oneBiz = await business({ agent: a.id });
    const twoBiz = await business({ agent: a.id });
    await q('DELETE FROM referral_bounty_reviews WHERE business_id = ANY ($1::uuid[])', [[oneBiz.id, twoBiz.id]]);
    const out = await Promise.allSettled([
      service.review(id, oneBiz.id, true, undefined, actor),
      service.review(id, twoBiz.id, true, undefined, actor),
    ]);
    const reserved = out.filter((r) => r.status === 'fulfilled' && r.value.outcome === 'reserved');
    expect(reserved).toHaveLength(1);
    expect(await bounties()).toHaveLength(1);
    const unpaidApproved = await q(
      `SELECT r.business_id FROM referral_bounty_reviews r
       WHERE r.status = 'approved' AND NOT EXISTS (
         SELECT 1 FROM referral_bounties b WHERE b.business_id = r.business_id)`
    );
    expect(unpaidApproved).toEqual([]);
  });

  it('refuses to reject a referral that is already approved', async () => {
    const id = await launch();
    const a = await agent();
    const b = await business({ agent: a.id });
    await expect(service.review(id, b.id, false, 'Too late', actor)).rejects.toThrow('already approved');
    expect(await one('SELECT status FROM referral_bounty_reviews WHERE business_id = $1', [b.id])).toMatchObject({ status: 'approved' });
  });
});
