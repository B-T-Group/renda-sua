import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { OnEvent } from '@nestjs/event-emitter';
import { AccountsService } from '../accounts/accounts.service';
import { floorToMinor } from '../commissions/money-rounding';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import {
  STRIPE_CONNECT_PAYOUT_READY_EVENT,
  StripeConnectService,
} from '../stripe-payments/stripe-connect.service';
import type { StripeConnectPayoutReadyEvent } from '../stripe-payments/stripe-connect.service';
import {
  StripePaymentsDatabaseService,
  type StripePaymentEntity,
} from '../stripe-payments/stripe-payments-database.service';
import { StripeService } from '../stripe-payments/stripe.service';
import { isStripeIdempotencyInProgressError } from '../stripe-payments/stripe-idempotency';

export type AutoPayoutTrigger = 'commission' | 'retry' | 'connect_ready';

export interface AutoPayoutTarget {
  accountId: string;
  userId: string;
  currency: string;
  /** Order that triggered the credit (commission trigger only, for logs and alerts). */
  orderNumber?: string;
}

export interface AutoPayoutResult {
  status: 'paid' | 'skipped' | 'failed';
  reason?: string;
  amount?: number;
  transactionId?: string;
  transferId?: string;
}

export const AUTO_PAYOUT_ENTITY = 'auto_payout';
/** Another sweep debited the wallet first: benign, never alerted or backed off. */
export const SUPERSEDED = 'SUPERSEDED';
export const CONNECT_NOT_READY = 'CONNECT_NOT_READY';
const ALERT_WINDOW_MS = 24 * 60 * 60 * 1000;
const MERCHANT_NOTICE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_BACKOFF_MS = 3 * 60 * 60 * 1000;
/** Pending rows younger than this may still be in flight. */
const PENDING_GRACE_MS = 15 * 60 * 1000;
/** Stripe keeps idempotency keys for 24h; past this we never re-send a transfer. */
const PENDING_REPLAY_MAX_MS = 23 * 60 * 60 * 1000;
const ID_CHUNK = 200;

export function debitKey(txId: string): string {
  return `stripe_auto_payout:${txId}`;
}
export function revertKey(txId: string): string {
  return `stripe_auto_payout_revert:${txId}`;
}

/**
 * True when we cannot know whether Stripe created the transfer (network error,
 * Stripe 5xx, idempotent request still in flight). Then the wallet is NOT
 * re-credited: the row stays pending and the retry job replays it with the same
 * idempotency key, which returns the original transfer if it exists.
 */
export function isAmbiguousTransferError(error: unknown): boolean {
  const err = error as { type?: string; statusCode?: number; message?: string; raw?: { message?: string } };
  if (isStripeIdempotencyInProgressError(error)) return true;
  if (err?.type === 'StripeConnectionError' || err?.type === 'StripeAPIError') return true;
  if (typeof err?.statusCode === 'number') return err.statusCode >= 500;
  return !err?.type;
}

function stripeCode(error: unknown): { code: string; message: string } {
  const err = error as { code?: string; message?: string; raw?: { code?: string; message?: string } };
  return {
    code: String(err?.code || err?.raw?.code || 'unknown'),
    message: String(err?.raw?.message || err?.message || error),
  };
}

/**
 * Stripe auto-payout of a whole merchant location wallet balance (Stripe rail,
 * auto_withdraw_commissions on).
 *
 * Money safety: the wallet is debited FIRST with the ledger's guarded atomic
 * decrement (available_balance >= amount, unique idempotency key), and only then
 * is the Stripe Transfer created (idempotency key transfer_<reference>). Two
 * concurrent sweeps can never both move the same balance: the second debit fails
 * the guard and stops before Stripe. A failed transfer re-credits the wallet once
 * (unique revert key). A crash between debit and transfer leaves a pending row
 * that the retry job replays with the same Stripe idempotency key.
 */
@Injectable()
export class StripeAutoPayoutService {
  private readonly logger = new Logger(StripeAutoPayoutService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly accountsService: AccountsService,
    private readonly stripeService: StripeService,
    private readonly connectService: StripeConnectService,
    private readonly databaseService: StripePaymentsDatabaseService,
    private readonly paymentRouting: PaymentRoutingService,
    @Optional() private readonly notifications?: NotificationsService
  ) {}

  private generateReference(): string {
    const timestamp = Date.now().toString().slice(-8);
    const random = Math.random().toString(36).slice(2, 6);
    return `SP${timestamp}${random}`;
  }

  /** Pay out the wallet's full available balance (rounded down to minor units). */
  async sweepAccount(target: AutoPayoutTarget, trigger: AutoPayoutTrigger): Promise<AutoPayoutResult> {
    const connect = await this.connectService.getByUserId(target.userId);
    const ready = !!connect && connect.charges_enabled && connect.payouts_enabled;
    const balance = await this.accountsService.getAccountBalance(target.accountId);
    const amount = floorToMinor(Number(balance?.availableBalance ?? 0), target.currency);
    if (!(amount > 0)) return { status: 'skipped', reason: 'NO_BALANCE' };

    if (!connect || !ready) {
      const reason = connect ? CONNECT_NOT_READY : 'NO_CONNECT_ACCOUNT';
      // Only a fresh credit records the failure; the retry job never selects these wallets.
      if (trigger === 'commission') {
        const tx = await this.createRow(target, amount, trigger);
        await this.markFailed(tx.id, reason, 'Stripe Connect account is not payout-ready');
        await this.onFailure(target, tx.id, reason, amount, trigger, 'Stripe Connect account is not payout-ready');
        if (reason === CONNECT_NOT_READY) await this.maybeNotifyMerchant(target, tx.id, amount);
      }
      return { status: 'skipped', reason };
    }
    const connectCurrency = (connect.default_currency ?? '').toUpperCase();
    if (connectCurrency && connectCurrency !== target.currency.toUpperCase()) {
      return { status: 'skipped', reason: 'CURRENCY_MISMATCH' };
    }

    const tx = await this.createRow(target, amount, trigger);
    const debit = await this.accountsService.registerTransaction({
      accountId: target.accountId,
      amount,
      transactionType: 'withdrawal',
      memo: `Auto payout - ${tx.reference}`,
      referenceId: tx.id,
      idempotencyKey: debitKey(tx.id),
    });
    if (!debit.success) {
      const insufficient = /insufficient/i.test(debit.error ?? '');
      const code = insufficient ? SUPERSEDED : 'WITHDRAWAL_FAILED';
      await this.markFailed(tx.id, code, debit.error ?? 'debit failed');
      if (!insufficient) await this.onFailure(target, tx.id, code, amount, trigger, debit.error);
      return { status: insufficient ? 'skipped' : 'failed', reason: code, transactionId: tx.id };
    }
    return this.transferDebited(target, tx.id, tx.reference, amount, connect.stripe_account_id, trigger);
  }

  private async transferDebited(
    target: AutoPayoutTarget,
    txId: string,
    reference: string,
    amount: number,
    destination: string,
    trigger: AutoPayoutTrigger
  ): Promise<AutoPayoutResult> {
    try {
      const transfer = await this.stripeService.createTransfer({
        amount,
        currency: target.currency,
        destinationAccountId: destination,
        reference,
        description: `Auto payout ${reference}`,
        metadata: { account_id: target.accountId, trigger },
      });
      await this.databaseService
        .updateTransaction(txId, { status: 'success', stripe_payment_intent_id: transfer.id })
        .catch((e: any) =>
          this.logger.error(`stripe_auto_payout status update failed tx=${txId} transfer=${transfer.id}: ${e?.message}`)
        );
      this.logger.log(`stripe_auto_payout_paid account=${target.accountId} amount=${amount} ${target.currency} transfer=${transfer.id} trigger=${trigger}`);
      return { status: 'paid', amount, transactionId: txId, transferId: transfer.id };
    } catch (error: unknown) {
      const details = stripeCode(error);
      if (isAmbiguousTransferError(error)) {
        this.logger.error(`stripe_auto_payout_unknown_outcome tx=${txId} account=${target.accountId} amount=${amount} ${target.currency}: ${details.message} (left pending for replay)`);
        return { status: 'failed', reason: 'TRANSFER_OUTCOME_UNKNOWN', amount, transactionId: txId };
      }
      const code = `TRANSFER_FAILED:${details.code}`.slice(0, 50);
      const reverted = await this.accountsService.registerTransaction({
        accountId: target.accountId,
        amount,
        transactionType: 'deposit',
        memo: `Auto payout returned to wallet - ${reference}`,
        referenceId: txId,
        idempotencyKey: revertKey(txId),
        skipCashAdvanceRepayment: true,
      });
      const finalCode = reverted.success ? code : 'TRANSFER_FAILED_REVERT_FAILED';
      const message = reverted.success
        ? `[${details.code}] ${details.message}`
        : `[${details.code}] ${details.message}; wallet re-credit failed: ${reverted.error}`;
      await this.markFailed(txId, finalCode, message);
      this.logger.error(`stripe_auto_payout_failed account=${target.accountId} amount=${amount} ${target.currency} code=${finalCode} trigger=${trigger} message=${details.message}`);
      await this.onFailure(target, txId, finalCode, amount, trigger, message);
      return { status: 'failed', reason: finalCode, amount, transactionId: txId };
    }
  }

  private async createRow(target: AutoPayoutTarget, amount: number, trigger: AutoPayoutTrigger) {
    return this.databaseService.createTransaction({
      reference: this.generateReference(),
      amount,
      currency: target.currency,
      description: target.orderNumber
        ? `Auto payout (${trigger}) after order ${target.orderNumber}`
        : `Auto payout (${trigger})`,
      account_id: target.accountId,
      transaction_type: 'GIVE_CHANGE',
      // Outgoing transfer row: never routed through the payment callback processor,
      // so it stays out of the inbound StripePaymentEntity union on purpose.
      payment_entity: AUTO_PAYOUT_ENTITY as unknown as StripePaymentEntity,
      entity_id: target.accountId,
    });
  }

  private async markFailed(txId: string, code: string, message: string): Promise<void> {
    await this.databaseService
      .updateTransaction(txId, { status: 'failed', error_code: code.slice(0, 50), error_message: message })
      .catch((e: any) => this.logger.error(`stripe_auto_payout mark failed tx=${txId}: ${e?.message}`));
  }

  /** Earlier failed rows for this wallet + reason since `since` (excluding the current row). */
  async priorFailureCount(accountId: string, code: string, sinceMs: number, excludeTxId: string): Promise<number> {
    const res = await this.hasura.executeQuery<{ stripe_payment_transactions: { id: string }[] }>(
      `query AutoPayoutPriorFailures($entity: String!, $accountId: String!, $code: String!, $since: timestamptz!, $exclude: uuid!) {
        stripe_payment_transactions(
          where: {
            payment_entity: { _eq: $entity }
            entity_id: { _eq: $accountId }
            status: { _eq: "failed" }
            error_code: { _eq: $code }
            created_at: { _gte: $since }
            id: { _neq: $exclude }
          }
          limit: 1
        ) { id }
      }`,
      {
        entity: AUTO_PAYOUT_ENTITY,
        accountId,
        code,
        since: new Date(Date.now() - sinceMs).toISOString(),
        exclude: excludeTxId,
      }
    );
    return res?.stripe_payment_transactions?.length ?? 0;
  }

  /** Admin alert, at most one per wallet per reason per 24h. Never throws. */
  private async onFailure(
    target: AutoPayoutTarget,
    txId: string,
    reason: string,
    amount: number,
    trigger: AutoPayoutTrigger,
    message?: string
  ): Promise<void> {
    try {
      if (!this.notifications) return;
      if ((await this.priorFailureCount(target.accountId, reason, ALERT_WINDOW_MS, txId)) > 0) return;
      await this.notifications.notifyAdminsStripeAutoPayoutFailed({
        accountId: target.accountId,
        userId: target.userId,
        amount,
        currency: target.currency,
        reason,
        trigger,
        orderNumber: target.orderNumber,
        message,
      });
    } catch (error: any) {
      this.logger.warn(`stripe_auto_payout alert failed account=${target.accountId}: ${error?.message}`);
    }
  }

  /** Ask the merchant to finish Stripe verification, at most once a week per wallet. Never throws. */
  private async maybeNotifyMerchant(target: AutoPayoutTarget, txId: string, amount: number): Promise<void> {
    try {
      if (!this.notifications) return;
      if ((await this.priorFailureCount(target.accountId, CONNECT_NOT_READY, MERCHANT_NOTICE_WINDOW_MS, txId)) > 0) return;
      await this.notifications.notifyStripeVerificationNeededForPayout({
        userId: target.userId,
        amount,
        currency: target.currency,
      });
    } catch (error: any) {
      this.logger.warn(`stripe_auto_payout merchant notice failed user=${target.userId}: ${error?.message}`);
    }
  }

  // ---------------------------------------------------------------- triggers

  /** Stripe webhook says the Connect account is payout-ready: sweep that user's wallets now. */
  @OnEvent(STRIPE_CONNECT_PAYOUT_READY_EVENT, { async: true })
  async onConnectPayoutReady(event: StripeConnectPayoutReadyEvent): Promise<void> {
    try {
      const rows = await this.eligibleWallets([event.userId], new Map([[event.userId, event.defaultCurrency ?? null]]));
      for (const row of rows) {
        await this.safeSweep(row, 'connect_ready');
      }
    } catch (error: any) {
      this.logger.error(`stripe_auto_payout connect-ready sweep failed user=${event.userId}: ${error?.message}`);
    }
  }

  /** Hourly retry: replay interrupted payouts, then sweep stuck balances of payout-ready wallets. */
  @Cron(CronExpression.EVERY_HOUR)
  async runRetrySweep(): Promise<{ swept: number; paid: number; failed: number }> {
    const totals = { swept: 0, paid: 0, failed: 0 };
    try {
      await this.replayPending();
      const ready = await this.payoutReadyUsers();
      if (ready.size === 0) return totals;
      const backoff = await this.recentlyFailedAccounts();
      const wallets = await this.eligibleWallets([...ready.keys()], ready);
      for (const wallet of wallets) {
        if (backoff.has(wallet.accountId)) continue;
        totals.swept += 1;
        const result = await this.safeSweep(wallet, 'retry');
        if (result.status === 'paid') totals.paid += 1;
        if (result.status === 'failed') totals.failed += 1;
      }
      if (totals.swept > 0) this.logger.log(`stripe_auto_payout_retry ${JSON.stringify(totals)}`);
    } catch (error: any) {
      this.logger.error(`stripe_auto_payout_retry failed: ${error?.message ?? error}`);
    }
    return totals;
  }

  private async safeSweep(target: AutoPayoutTarget, trigger: AutoPayoutTrigger): Promise<AutoPayoutResult> {
    try {
      const rail = await this.paymentRouting.resolveRailForUser(target.userId);
      if (rail !== 'stripe') return { status: 'skipped', reason: 'NOT_STRIPE_RAIL' };
      return await this.sweepAccount(target, trigger);
    } catch (error: any) {
      this.logger.error(`stripe_auto_payout sweep error account=${target.accountId}: ${error?.message}`);
      return { status: 'failed', reason: 'ERROR' };
    }
  }

  private async payoutReadyUsers(): Promise<Map<string, string | null>> {
    const res = await this.hasura.executeQuery<{
      stripe_connect_accounts: { user_id: string; default_currency: string | null }[];
    }>(
      `query AutoPayoutReadyConnect {
        stripe_connect_accounts(where: { charges_enabled: { _eq: true }, payouts_enabled: { _eq: true } }) {
          user_id
          default_currency
        }
      }`,
      {}
    );
    return new Map((res?.stripe_connect_accounts ?? []).map((r) => [r.user_id, r.default_currency]));
  }

  private async recentlyFailedAccounts(): Promise<Set<string>> {
    const res = await this.hasura.executeQuery<{ stripe_payment_transactions: { entity_id: string }[] }>(
      `query AutoPayoutRecentFailures($entity: String!, $since: timestamptz!, $superseded: String!) {
        stripe_payment_transactions(
          where: {
            payment_entity: { _eq: $entity }
            status: { _eq: "failed" }
            created_at: { _gte: $since }
            error_code: { _neq: $superseded }
          }
        ) { entity_id }
      }`,
      {
        entity: AUTO_PAYOUT_ENTITY,
        since: new Date(Date.now() - RETRY_BACKOFF_MS).toISOString(),
        superseded: SUPERSEDED,
      }
    );
    return new Set((res?.stripe_payment_transactions ?? []).map((r) => r.entity_id));
  }

  /**
   * Business location wallets with a positive balance and auto_withdraw_commissions on.
   * Personal (user-level) wallets are never swept: they can hold client top-ups and
   * order holds, not just earnings. Currency must match the Connect account when known.
   */
  async eligibleWallets(userIds: string[], connectCurrency: Map<string, string | null>): Promise<AutoPayoutTarget[]> {
    const out: AutoPayoutTarget[] = [];
    for (let i = 0; i < userIds.length; i += ID_CHUNK) {
      const ids = userIds.slice(i, i + ID_CHUNK);
      const res = await this.hasura.executeQuery<{
        accounts: { id: string; user_id: string; currency: string }[];
      }>(
        `query AutoPayoutEligibleWallets($ids: [uuid!]!) {
          accounts(
            where: {
              user_id: { _in: $ids }
              is_active: { _eq: true }
              available_balance: { _gt: 0 }
              business_location: { auto_withdraw_commissions: { _eq: true } }
            }
          ) { id user_id currency }
        }`,
        { ids }
      );
      for (const row of res?.accounts ?? []) {
        const want = (connectCurrency.get(row.user_id) ?? '').toUpperCase();
        if (want && want !== String(row.currency).toUpperCase()) continue;
        out.push({ accountId: row.id, userId: row.user_id, currency: row.currency });
      }
    }
    return out;
  }

  /**
   * Payouts interrupted after the wallet debit (process crash, deploy): re-send the
   * transfer with the same reference, so Stripe's idempotency key returns the
   * original transfer instead of paying twice. Rows past Stripe's 24h key window
   * are only alerted, never re-sent.
   */
  async replayPending(): Promise<void> {
    const now = Date.now();
    const res = await this.hasura.executeQuery<{
      stripe_payment_transactions: { id: string; reference: string; amount: number; currency: string; entity_id: string; created_at: string }[];
    }>(
      `query AutoPayoutPending($entity: String!, $before: timestamptz!) {
        stripe_payment_transactions(
          where: { payment_entity: { _eq: $entity }, status: { _eq: "pending" }, created_at: { _lte: $before } }
          limit: 50
        ) { id reference amount currency entity_id created_at }
      }`,
      { entity: AUTO_PAYOUT_ENTITY, before: new Date(now - PENDING_GRACE_MS).toISOString() }
    );
    for (const row of res?.stripe_payment_transactions ?? []) {
      try {
        await this.replayOne(row, now);
      } catch (error: any) {
        this.logger.error(`stripe_auto_payout replay failed tx=${row.id}: ${error?.message}`);
      }
    }
  }

  private async replayOne(
    row: { id: string; reference: string; amount: number; currency: string; entity_id: string; created_at: string },
    now: number
  ): Promise<void> {
    const debited = await this.hasDebit(row.id);
    if (!debited) {
      await this.markFailed(row.id, 'ABANDONED', 'Interrupted before the wallet debit; nothing moved');
      return;
    }
    const owner = await this.accountOwner(row.entity_id);
    if (!owner) return;
    const target: AutoPayoutTarget = { accountId: row.entity_id, userId: owner, currency: row.currency };
    if (now - new Date(row.created_at).getTime() > PENDING_REPLAY_MAX_MS) {
      await this.markFailed(row.id, 'STALE_PENDING', 'Wallet debited but transfer outcome unknown after 23h; reconcile by hand');
      await this.onFailure(target, row.id, 'STALE_PENDING', Number(row.amount), 'retry');
      return;
    }
    const connect = await this.connectService.getByUserId(owner);
    if (!connect) return;
    await this.transferDebited(target, row.id, row.reference, Number(row.amount), connect.stripe_account_id, 'retry');
  }

  private async hasDebit(txId: string): Promise<boolean> {
    const res = await this.hasura.executeQuery<{ account_transactions: { id: string }[] }>(
      `query AutoPayoutDebit($key: String!) {
        account_transactions(where: { idempotency_key: { _eq: $key } }, limit: 1) { id }
      }`,
      { key: debitKey(txId) }
    );
    return (res?.account_transactions?.length ?? 0) > 0;
  }

  private async accountOwner(accountId: string): Promise<string | null> {
    const res = await this.hasura.executeQuery<{ accounts_by_pk: { user_id: string } | null }>(
      `query AutoPayoutAccountOwner($id: uuid!) { accounts_by_pk(id: $id) { user_id } }`,
      { id: accountId }
    );
    return res?.accounts_by_pk?.user_id ?? null;
  }
}
