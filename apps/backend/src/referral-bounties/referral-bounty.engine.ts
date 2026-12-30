import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AccountsService } from '../accounts/accounts.service';
import { DatabaseService, type DatabaseQuery } from '../database/database.service';
import { GiveChangePayoutService, type GiveChangeProvider } from '../mobile-payments/give-change-payout.service';
import { MobilePaymentsService } from '../mobile-payments/mobile-payments.service';
import { ReferralBountyNotifier } from './referral-bounty.notifier';
import {
  bountyIdempotencyKey,
  evaluateReferral,
  hasBudgetLeft,
  isCampaignOpen,
  type BountyPersona,
  type BountyStatus,
  type CampaignRow,
  type ReferralFacts,
} from './referral-bounty.policy';
import { BOUNTY_COLUMNS, CAMPAIGN_COLUMNS, LOCK_CAMPAIGN, LOCK_RESERVE, PAYOUT_PHONE, REFERRAL_FACTS } from './referral-bounty.sql';

export interface BountyRow {
  id: string;
  campaign_id: string;
  business_id: string;
  referrer_user_id: string;
  referrer_persona: BountyPersona;
  referrer_business_id: string | null;
  amount: string | number;
  currency: string;
  status: BountyStatus;
  idempotency_key: string;
  account_id: string | null;
  payout_phone_e164: string | null;
  mobile_payment_transaction_id: string | null;
  payout_note: string | null;
  attempts: number;
  qualified_at: Date;
  payout_started_at: Date | null;
  settled_at: Date | null;
}

export type ReserveOutcome = 'reserved' | 'not_qualified' | 'closed' | 'budget_exhausted' | 'referrer_cap' | 'duplicate';

const HQ_EMAIL = 'hq@rendasua.com';
const STALE_PAYOUT_MS = 15 * 60_000;

export function loadFacts(
  query: DatabaseQuery,
  c: CampaignRow,
  f: { referrerUserId?: string; businessId?: string; candidatesOnly?: boolean; limit?: number } = {}
): Promise<ReferralFacts[]> {
  return query<ReferralFacts>(REFERRAL_FACTS, [
    c.starts_at,
    c.ends_at,
    f.referrerUserId ?? null,
    f.businessId ?? null,
    f.candidatesOnly ?? false,
    f.limit ?? 500,
    c.id,
  ]);
}

@Injectable()
export class ReferralBountyEngine {
  private readonly logger = new Logger(ReferralBountyEngine.name);
  private running = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly accounts: AccountsService,
    private readonly payouts: GiveChangePayoutService,
    private readonly notifier: ReferralBountyNotifier,
    private readonly mobilePayments: MobilePaymentsService
  ) {}

  @Cron('*/2 * * * *')
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.sweep();
    } catch (error: any) {
      this.logger.error(`Referral bounty sweep failed: ${error?.message ?? error}`);
    } finally {
      this.running = false;
    }
  }

  async sweep(): Promise<void> {
    await this.db.query(
      `UPDATE public.referral_bounty_campaigns
       SET status = 'ended', end_reason = 'expired', ended_at = ends_at, updated_at = now()
       WHERE status = 'launched' AND ends_at < now()`
    );
    const live = await this.db.query<CampaignRow>(
      `SELECT ${CAMPAIGN_COLUMNS} FROM public.referral_bounty_campaigns WHERE status = 'launched' AND starts_at <= now()`
    );
    for (const c of live) {
      try {
        await this.qualifyCampaign(c);
      } catch (error: any) {
        this.logger.error(`Referral bounty qualification failed for ${c.id}: ${error?.message ?? error}`);
      }
    }
    await this.settleOpen();
    for (const c of live) {
      if (!c.announced_at) await this.notifier.announce(c.id);
    }
  }

  async qualifyCampaign(c: CampaignRow): Promise<number> {
    const facts = await loadFacts((t, p) => this.db.query(t, p), c, { candidatesOnly: true, limit: 2000 });
    let reserved = 0;
    for (const f of facts) {
      if (evaluateReferral(c, f).stage !== 'qualified') continue;
      const outcome = await this.reserve(c.id, f.business_id);
      if (outcome === 'reserved') reserved++;
      if (outcome === 'closed' || outcome === 'budget_exhausted') break;
    }
    return reserved;
  }

  /**
   * Reserves budget and records the bounty in one transaction. The campaign row
   * lock serializes concurrent approvals; the CHECK on committed_amount and the
   * UNIQUE business_id are the backstops.
   */
  async reserve(campaignId: string, businessId: string): Promise<ReserveOutcome> {
    return this.db.transaction((q) => this.reserveWithQuery(q, campaignId, businessId));
  }

  /**
   * Same reservation as `reserve`, on a caller-owned transaction. The caller
   * must take LOCK_RESERVE before LOCK_CAMPAIGN.
   */
  async reserveWithQuery(q: DatabaseQuery, campaignId: string, businessId: string): Promise<ReserveOutcome> {
    // Global lock first: duplicate-identity checks span campaigns.
    await q(LOCK_RESERVE);
    const [c] = await q<CampaignRow>(LOCK_CAMPAIGN, [campaignId]);
    if (!c || !isCampaignOpen(c, new Date())) return 'closed';
    const existing = await q('SELECT 1 FROM public.referral_bounties WHERE business_id = $1', [businessId]);
    if (existing.length) return 'duplicate';
    const [f] = await loadFacts(q, c, { businessId });
    if (!f || evaluateReferral(c, f).stage !== 'qualified') return 'not_qualified';
    if (await this.referrerCapped(q, c, f.referrer_user_id)) return 'referrer_cap';
    if (!hasBudgetLeft(c)) {
      await this.exhaust(q, c.id);
      return 'budget_exhausted';
    }
    await this.insertBounty(q, c, f);
    return 'reserved';
  }

  private async referrerCapped(q: DatabaseQuery, c: CampaignRow, referrerUserId: string): Promise<boolean> {
    if (!c.max_bounties_per_referrer) return false;
    const [{ n }] = await q<{ n: number }>(
      'SELECT count(*)::int AS n FROM public.referral_bounties WHERE campaign_id = $1 AND referrer_user_id = $2',
      [c.id, referrerUserId]
    );
    return n >= c.max_bounties_per_referrer;
  }

  private async insertBounty(q: DatabaseQuery, c: CampaignRow, f: ReferralFacts): Promise<void> {
    await q(
      `INSERT INTO public.referral_bounties
         (campaign_id, business_id, business_owner_user_id, referrer_user_id, referrer_persona,
          agent_id, referrer_business_id, amount, currency, idempotency_key, identity_phones)
       SELECT id, $2, $3, $4, $5, $6, $7, bounty_amount, currency, $8, $9::text[]
       FROM public.referral_bounty_campaigns WHERE id = $1`,
      [c.id, f.business_id, f.owner_user_id, f.referrer_user_id, f.referrer_persona,
        f.agent_id, f.referrer_business_id, bountyIdempotencyKey(c.id, f.business_id), f.owner_phones]
    );
    await q(
      `UPDATE public.referral_bounty_campaigns
       SET committed_amount = committed_amount + bounty_amount, updated_at = now() WHERE id = $1`,
      [c.id]
    );
    if (!hasBudgetLeft({ ...c, committed_amount: Number(c.committed_amount) + Number(c.bounty_amount) })) {
      await this.exhaust(q, c.id);
    }
  }

  private async exhaust(q: DatabaseQuery, id: string) {
    await q(
      `UPDATE public.referral_bounty_campaigns
       SET status = 'ended', end_reason = 'budget_exhausted', ended_at = now(), updated_at = now() WHERE id = $1`,
      [id]
    );
  }

  async settleOpen(): Promise<void> {
    const open = await this.db.query<{ id: string }>(
      `SELECT id FROM public.referral_bounties
       WHERE status NOT IN ('paid', 'wallet') AND (lease_until IS NULL OR lease_until < now())
       ORDER BY qualified_at LIMIT 100`
    );
    for (const { id } of open) await this.settle(id);
  }

  async settleBusiness(businessId: string): Promise<void> {
    const [row] = await this.db.query<{ id: string }>(
      'SELECT id FROM public.referral_bounties WHERE business_id = $1',
      [businessId]
    );
    if (row) await this.settle(row.id);
  }

  async settle(id: string): Promise<void> {
    const [row] = await this.db.query<BountyRow>(
      `UPDATE public.referral_bounties SET lease_until = now() + interval '10 minutes'
       WHERE id = $1 AND status NOT IN ('paid', 'wallet') AND (lease_until IS NULL OR lease_until < now())
       RETURNING ${BOUNTY_COLUMNS}`,
      [id]
    );
    if (!row) return;
    let retry = false;
    try {
      let current: BountyRow | null = row;
      if (current.status === 'reserved') current = await this.credit(current);
      if (current?.status === 'credited') current = await this.startPayout(current);
      if (current && (current.status === 'paying_out' || current.status === 'payout_pending')) {
        await this.reconcile(current);
      }
    } catch (error: any) {
      retry = true;
      this.logger.error(`Referral bounty ${id} settlement failed: ${error?.message ?? error}`);
    }
    await this.db.query(
      retry
        ? `UPDATE public.referral_bounties SET attempts = attempts + 1, lease_until = now() + interval '5 minutes', updated_at = now() WHERE id = $1`
        : 'UPDATE public.referral_bounties SET lease_until = NULL WHERE id = $1',
      [id]
    );
  }

  private async move(row: BountyRow, to: BountyStatus, set = '', params: unknown[] = []): Promise<BountyRow | null> {
    const [next] = await this.db.query<BountyRow>(
      `UPDATE public.referral_bounties SET status = $3, updated_at = now()${set ? `, ${set}` : ''}
       WHERE id = $1 AND status = $2 RETURNING ${BOUNTY_COLUMNS}`,
      [row.id, row.status, to, ...params]
    );
    return next ?? null;
  }

  private async note(row: BountyRow, note: string): Promise<never> {
    await this.db.query('UPDATE public.referral_bounties SET payout_note = $2 WHERE id = $1', [row.id, note]);
    throw new Error(note);
  }

  /** HQ funds the referrer's wallet. Both legs are keyed, so a retry never pays twice. */
  private async credit(row: BountyRow): Promise<BountyRow | null> {
    const amount = Number(row.amount);
    const [hq] = await this.db.query<{ id: string }>(
      `SELECT a.id FROM public.accounts a JOIN public.users u ON u.id = a.user_id
       WHERE u.email = $1 AND a.currency::text = $2 AND a.business_location_id IS NULL LIMIT 1`,
      [HQ_EMAIL, row.currency]
    );
    if (!hq) return this.note(row, 'hq_account_missing');
    const accountId = row.account_id ?? (await this.pinAccount(row));
    const debit = await this.accounts.registerTransaction({
      accountId: hq.id,
      amount,
      transactionType: 'payment',
      memo: 'Referral bonus funding',
      referenceId: row.id,
      allowNegative: true,
      idempotencyKey: `${row.idempotency_key}:funding`,
    });
    if (!debit.success) return this.note(row, 'funding_failed');
    const credit = await this.accounts.registerTransaction({
      accountId,
      amount,
      transactionType: 'deposit',
      memo: 'Referral bonus',
      referenceId: row.id,
      idempotencyKey: `${row.idempotency_key}:credit`,
    });
    if (!credit.success) return this.note(row, 'credit_failed');
    return this.move(row, 'credited', 'credited_at = now(), payout_note = NULL');
  }

  /** Business referrers use their location wallet, like earlier referral rewards. */
  private async pinAccount(row: BountyRow): Promise<string> {
    let id: string | undefined;
    if (row.referrer_business_id) {
      const [loc] = await this.db.query<{ id: string }>(
        `SELECT a.id FROM public.accounts a JOIN public.business_locations l ON l.id = a.business_location_id
         WHERE a.user_id = $1 AND l.business_id = $2 AND a.currency::text = $3 AND a.is_active
         ORDER BY l.is_active DESC, l.is_primary DESC, a.created_at LIMIT 1`,
        [row.referrer_user_id, row.referrer_business_id, row.currency]
      );
      id = loc?.id;
    }
    if (!id) {
      await this.db.query(
        `INSERT INTO public.accounts (user_id, currency, available_balance, withheld_balance, is_active)
         SELECT referrer_user_id, currency, 0, 0, true FROM public.referral_bounties WHERE id = $1
         ON CONFLICT DO NOTHING`,
        [row.id]
      );
      const [own] = await this.db.query<{ id: string }>(
        `SELECT id FROM public.accounts WHERE user_id = $1 AND currency::text = $2
         AND business_location_id IS NULL AND is_active`,
        [row.referrer_user_id, row.currency]
      );
      id = own?.id;
    }
    if (!id) return this.note(row, 'wallet_unavailable');
    await this.db.query('UPDATE public.referral_bounties SET account_id = $2 WHERE id = $1 AND account_id IS NULL', [row.id, id]);
    return id;
  }

  /**
   * At most one Mobile Money attempt per bounty. The row leaves 'credited'
   * before the provider is called and never returns to it.
   */
  private async startPayout(row: BountyRow): Promise<BountyRow | null> {
    const [phone] = await this.db.query<{ phone_e164: string }>(PAYOUT_PHONE, [row.referrer_user_id]);
    if (!phone) return this.finish(row, 'wallet', 'no_verified_phone');
    const pin = await this.accounts.getWithdrawalConfig(row.account_id as string);
    if (pin.requirePin) return this.finish(row, 'wallet', 'withdrawal_pin_required');
    const provider = await this.mobilePayments.resolveProviderFromRequest({ customerPhone: phone.phone_e164 });
    if ((provider === 'fedapay') !== (row.currency === 'XOF')) return this.finish(row, 'wallet', 'payout_provider_mismatch');
    const claimed = await this.move(row, 'paying_out', 'payout_started_at = now(), payout_phone_e164 = $4', [phone.phone_e164]);
    if (!claimed) return null;
    try {
      const result = await this.payouts.executeGiveChangePayout(
        {
          amount: Number(row.amount),
          currency: row.currency,
          description: 'Referral bonus',
          customerPhone: phone.phone_e164,
          provider: provider as GiveChangeProvider,
          accountId: row.account_id as string,
          mtnUserId: row.referrer_user_id,
          withdrawalMemoPrefix: 'Referral bonus',
          entityId: row.id,
        },
        { throwOnWithdrawalFailure: false }
      );
      if (result.success && result.data?.transactionId) {
        return this.move(claimed, 'payout_pending', 'mobile_payment_transaction_id = $4', [result.data.transactionId]);
      }
    } catch (error: any) {
      this.logger.error(`Referral bounty ${row.id} payout threw: ${error?.message ?? error}`);
      return claimed;
    }
    return this.reconcile(claimed, true);
  }

  private async reconcile(row: BountyRow, attempted = false): Promise<BountyRow | null> {
    const [tx] = await this.db.query<{ id: string; status: string }>(
      `SELECT id, status::text AS status FROM public.mobile_payment_transactions
       WHERE entity_id = $1 AND account_id = $2 AND transaction_type::text = 'GIVE_CHANGE'
       ORDER BY created_at DESC LIMIT 1`,
      [row.id, row.account_id]
    );
    if (!tx) {
      const age = Date.now() - new Date(row.payout_started_at ?? 0).getTime();
      if (attempted || age > STALE_PAYOUT_MS) return this.finish(row, 'wallet', 'payout_not_started');
      return null;
    }
    if (tx.status === 'success') return this.finish(row, 'paid', null, tx.id);
    if (tx.status === 'failed' || tx.status === 'cancelled') return this.finish(row, 'wallet', 'payout_failed', tx.id);
    if (row.status === 'paying_out') await this.move(row, 'payout_pending', 'mobile_payment_transaction_id = $4', [tx.id]);
    return null;
  }

  private async finish(row: BountyRow, to: 'paid' | 'wallet', note: string | null, txId: string | null = null) {
    const done = await this.move(
      row,
      to,
      'settled_at = now(), payout_note = $4, mobile_payment_transaction_id = COALESCE($5::uuid, mobile_payment_transaction_id)',
      [note, txId]
    );
    if (done) {
      await this.notifier.notifySettled({
        bountyId: row.id,
        campaignId: row.campaign_id,
        userId: row.referrer_user_id,
        persona: row.referrer_persona,
        businessId: row.business_id,
        outcome: to,
        amount: Number(row.amount),
        currency: row.currency,
      });
    }
    return null;
  }
}
