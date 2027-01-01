import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccountsService } from '../accounts/accounts.service';
import { WithdrawalPinService } from '../admin/withdrawal-pin.service';
import { StripeConfig } from '../config/configuration';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { GeoScope } from '../rbac/platform-permissions';

export type WithdrawalPayoutMode = 'mobile_money' | 'stripe' | 'manual_request';
export type WithdrawalRequestStatus =
  | 'pending'
  | 'approved'
  | 'paid'
  | 'rejected'
  | 'cancelled';
export const WITHDRAWAL_PAYOUT_METHODS = [
  'bank_transfer',
  'cash_pickup',
  'mobile_wallet',
  'other',
] as const;
export type WithdrawalPayoutMethod = (typeof WITHDRAWAL_PAYOUT_METHODS)[number];

/** Same floor as Mobile Money wallet withdrawals (MIN_WITHDRAW_AMOUNT). */
export const MANUAL_WITHDRAWAL_MIN_AMOUNT = 150;

/** A pending row younger than this may still be mid-reservation by its creator. */
const RESERVATION_GRACE_MS = 2 * 60 * 1000;

const REQUEST_FIELDS = `
  id
  account_id
  user_id
  amount
  currency
  country_code
  payout_method
  payout_details
  note
  status
  idempotency_key
  approved_at
  approved_by_user_id
  paid_at
  paid_by_user_id
  payment_reference
  admin_note
  rejected_at
  rejected_by_user_id
  rejection_reason
  cancelled_at
  created_at
  updated_at
`;

export interface WithdrawalRequestRow {
  id: string;
  account_id: string;
  user_id: string;
  amount: number | string;
  currency: string;
  country_code: string | null;
  payout_method: WithdrawalPayoutMethod;
  payout_details: string;
  note: string | null;
  status: WithdrawalRequestStatus;
  idempotency_key: string | null;
  approved_at: string | null;
  approved_by_user_id: string | null;
  paid_at: string | null;
  paid_by_user_id: string | null;
  payment_reference: string | null;
  admin_note: string | null;
  rejected_at: string | null;
  rejected_by_user_id: string | null;
  rejection_reason: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateWithdrawalRequestInput {
  accountId: string;
  amount: number;
  payoutMethod: string;
  payoutDetails: string;
  note?: string | null;
  withdrawalPin?: string | null;
  idempotencyKey?: string | null;
}

interface AccountRow {
  id: string;
  user_id: string | null;
  currency: string;
  available_balance: number | string;
  withheld_balance: number | string;
  is_active: boolean;
}

const holdKey = (id: string) => `withdrawal-request-hold:${id}`;
const releaseKey = (id: string) => `withdrawal-request-release:${id}`;
const captureKey = (id: string) => `withdrawal-request-capture:${id}`;

function bad(error: string, message: string, data?: Record<string, unknown>) {
  return new HttpException(
    { success: false, error, message, ...(data ? { data } : {}) },
    HttpStatus.BAD_REQUEST
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

@Injectable()
export class WithdrawalRequestsService {
  private readonly logger = new Logger(WithdrawalRequestsService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly accounts: AccountsService,
    private readonly configService: ConfigService,
    private readonly pinService: WithdrawalPinService,
    private readonly notifications: NotificationsService
  ) {}

  // ---------------------------------------------------------------- market

  /**
   * Which payout path a user's market offers, from existing market config:
   * - stripe: Stripe-enabled country (STRIPE_ENABLED_COUNTRIES or
   *   country_onboarding_configs.payment_rail = 'stripe') with an active
   *   'stripe' row in supported_payment_systems.
   * - mobile_money: an active non-Stripe provider row for the country.
   * - manual_request: neither (no automated payout in that market).
   * Unknown country keeps today's Mobile Money behaviour.
   */
  async resolvePayoutModeForUser(userId: string): Promise<{
    mode: WithdrawalPayoutMode;
    countryCode: string | null;
  }> {
    const countryCode = await this.getUserCountryCode(userId);
    if (!countryCode) return { mode: 'mobile_money', countryCode: null };
    const res = await this.hasura.executeQuery<{
      supported_payment_systems: Array<{ name?: string | null }>;
      country_onboarding_configs: Array<{ payment_rail?: string | null }>;
    }>(
      `query WithdrawalPayoutMarket($country: bpchar!, $countryText: String!) {
        supported_payment_systems(
          where: { country: { _eq: $country }, active: { _eq: true } }
        ) { name }
        country_onboarding_configs(where: { country_code: { _eq: $countryText } }) {
          payment_rail
        }
      }`,
      { country: countryCode, countryText: countryCode }
    );
    const names = (res.supported_payment_systems ?? []).map((r) =>
      String(r.name ?? '')
        .trim()
        .toLowerCase()
    );
    const enabled =
      this.configService.get<StripeConfig>('stripe')?.enabledCountries ?? [];
    const stripeCountry =
      enabled.map((c) => c.toUpperCase()).includes(countryCode) ||
      res.country_onboarding_configs?.[0]?.payment_rail === 'stripe';
    if (stripeCountry && names.includes('stripe')) {
      return { mode: 'stripe', countryCode };
    }
    if (names.some((n) => n && n !== 'stripe')) {
      return { mode: 'mobile_money', countryCode };
    }
    return { mode: 'manual_request', countryCode };
  }

  private async getUserCountryCode(userId: string): Promise<string | null> {
    const res = await this.hasura.executeQuery<{
      users_by_pk: { country: string | null } | null;
    }>(
      `query WithdrawalRequestUserCountry($userId: uuid!) {
        users_by_pk(id: $userId) { country }
      }`,
      { userId }
    );
    const raw = res.users_by_pk?.country;
    const code = String(raw ?? '')
      .trim()
      .toUpperCase();
    if (/^[A-Z]{2}$/.test(code)) return code;
    // Legacy fallback, same order as PaymentRoutingService: business primary
    // location, then business/client/agent addresses.
    const addr = await this.hasura
      .executeQuery<{
        businesses: Array<{
          business_locations: Array<{
            address: { country: string | null } | null;
          }>;
        }>;
        business_addresses: Array<{
          address: { country: string | null } | null;
        }>;
        client_addresses: Array<{ address: { country: string | null } | null }>;
        agent_addresses: Array<{ address: { country: string | null } | null }>;
      }>(
        `query WithdrawalRequestAddressCountry($userId: uuid!) {
        businesses(where: { user_id: { _eq: $userId } }, limit: 1) {
          business_locations(
            where: { is_active: { _eq: true } }
            order_by: { is_primary: desc }
            limit: 1
          ) { address { country } }
        }
        business_addresses(where: { business: { user_id: { _eq: $userId } } }, limit: 1) { address { country } }
        client_addresses(where: { client: { user_id: { _eq: $userId } } }, limit: 1) { address { country } }
        agent_addresses(where: { agent: { user_id: { _eq: $userId } } }, limit: 1) { address { country } }
      }`,
        { userId }
      )
      .catch(() => null);
    const fallback =
      addr?.businesses?.[0]?.business_locations?.[0]?.address?.country ||
      addr?.business_addresses?.[0]?.address?.country ||
      addr?.client_addresses?.[0]?.address?.country ||
      addr?.agent_addresses?.[0]?.address?.country ||
      null;
    const fb = String(fallback ?? '')
      .trim()
      .toUpperCase();
    return /^[A-Z]{2}$/.test(fb) ? fb : null;
  }

  async getOptionsForAccount(userId: string, accountId: string) {
    const account = await this.getOwnedAccount(userId, accountId);
    const { mode, countryCode } = await this.resolvePayoutModeForUser(userId);
    const pin = await this.accounts.getBusinessWithdrawalPinStateByAccountId(
      accountId
    );
    const open = await this.listForUser(userId, { accountId, openOnly: true });
    return {
      mode,
      countryCode,
      currency: account.currency,
      availableBalance: Number(account.available_balance),
      minAmount: MANUAL_WITHDRAWAL_MIN_AMOUNT,
      requirePin: pin?.enabled === true,
      payoutMethods: WITHDRAWAL_PAYOUT_METHODS,
      openRequests: open.map((r) => {
        const {
          idempotency_key: _k,
          admin_note: _n,
          approved_by_user_id: _a,
          paid_by_user_id: _p,
          rejected_by_user_id: _r,
          ...rest
        } = r;
        return rest;
      }),
    };
  }

  // ---------------------------------------------------------------- reads

  private async getOwnedAccount(
    userId: string,
    accountId: string
  ): Promise<AccountRow> {
    const res = await this.hasura.executeQuery<{
      accounts_by_pk: AccountRow | null;
    }>(
      `query WithdrawalRequestAccount($id: uuid!) {
        accounts_by_pk(id: $id) {
          id user_id currency available_balance withheld_balance is_active
        }
      }`,
      { id: accountId }
    );
    const account = res.accounts_by_pk;
    if (!account || account.user_id !== userId || account.is_active !== true) {
      throw new NotFoundException({
        success: false,
        error: 'ACCOUNT_NOT_FOUND',
        message: 'Account not found',
      });
    }
    return account;
  }

  async getById(id: string): Promise<WithdrawalRequestRow | null> {
    const res = await this.hasura.executeQuery<{
      withdrawal_requests_by_pk: WithdrawalRequestRow | null;
    }>(
      `query WithdrawalRequestById($id: uuid!) {
        withdrawal_requests_by_pk(id: $id) { ${REQUEST_FIELDS} }
      }`,
      { id }
    );
    return res.withdrawal_requests_by_pk ?? null;
  }

  async listForUser(
    userId: string,
    opts: { accountId?: string; openOnly?: boolean } = {}
  ): Promise<WithdrawalRequestRow[]> {
    const where: Record<string, unknown> = { user_id: { _eq: userId } };
    if (opts.accountId) where.account_id = { _eq: opts.accountId };
    if (opts.openOnly) where.status = { _in: ['pending', 'approved'] };
    const res = await this.hasura.executeQuery<{
      withdrawal_requests: WithdrawalRequestRow[];
    }>(
      `query MyWithdrawalRequests($where: withdrawal_requests_bool_exp!) {
        withdrawal_requests(where: $where, order_by: { created_at: desc }, limit: 50) {
          ${REQUEST_FIELDS}
        }
      }`,
      { where }
    );
    const rows = res.withdrawal_requests ?? [];
    const out: WithdrawalRequestRow[] = [];
    for (const row of rows) out.push(await this.reconcileReservation(row));
    return out;
  }

  async listForAdmin(opts: {
    status?: string;
    currency?: string;
    countryCode?: string;
    scope?: GeoScope;
    limit?: number;
    offset?: number;
  }) {
    const where: Record<string, unknown> = {};
    if (opts.status && opts.status !== 'all') {
      const statuses = opts.status
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      where.status = { _in: statuses };
    }
    if (opts.currency) where.currency = { _eq: opts.currency.toUpperCase() };
    if (opts.countryCode)
      where.country_code = { _eq: opts.countryCode.toUpperCase() };
    const scoped = scopeCountries(opts.scope);
    if (scoped) {
      where._and = [
        ...(opts.countryCode
          ? [{ country_code: { _eq: opts.countryCode.toUpperCase() } }]
          : []),
        { country_code: { _in: scoped } },
      ];
      delete where.country_code;
    }
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const res = await this.hasura.executeQuery<{
      withdrawal_requests: Array<
        WithdrawalRequestRow & Record<string, unknown>
      >;
      withdrawal_requests_aggregate: { aggregate: { count: number } };
    }>(
      `query AdminWithdrawalRequests($where: withdrawal_requests_bool_exp!, $limit: Int!, $offset: Int!) {
        withdrawal_requests(where: $where, order_by: { created_at: desc }, limit: $limit, offset: $offset) {
          ${REQUEST_FIELDS}
          user { id first_name last_name email phone_number }
          account { id business_location_id business_location { name } }
        }
        withdrawal_requests_aggregate(where: $where) { aggregate { count } }
      }`,
      { where, limit, offset: Math.max(opts.offset ?? 0, 0) }
    );
    return {
      requests: res.withdrawal_requests ?? [],
      total: res.withdrawal_requests_aggregate?.aggregate?.count ?? 0,
    };
  }

  async getForAdmin(id: string, scope?: GeoScope) {
    const res = await this.hasura.executeQuery<{
      withdrawal_requests_by_pk:
        | (WithdrawalRequestRow & Record<string, unknown>)
        | null;
    }>(
      `query AdminWithdrawalRequest($id: uuid!) {
        withdrawal_requests_by_pk(id: $id) {
          ${REQUEST_FIELDS}
          user { id first_name last_name email phone_number country }
          account { id business_location_id available_balance withheld_balance business_location { name } }
          approved_by_user { id first_name last_name }
          paid_by_user { id first_name last_name }
          rejected_by_user { id first_name last_name }
        }
      }`,
      { id }
    );
    const row = res.withdrawal_requests_by_pk;
    if (!row || !scopeAllows(scope, row.country_code)) {
      throw new NotFoundException({
        success: false,
        error: 'REQUEST_NOT_FOUND',
      });
    }
    const ledger = await this.ledgerState(row);
    return { ...row, reservation: ledger };
  }

  // ---------------------------------------------------------------- ledger helpers

  private async ledgerState(row: { id: string; account_id: string }) {
    const res = await this.hasura.executeQuery<{
      account_transactions: Array<{ transaction_type: string }>;
    }>(
      `query WithdrawalRequestLedger($accountId: uuid!, $ref: uuid!) {
        account_transactions(
          where: { account_id: { _eq: $accountId }, reference_id: { _eq: $ref } }
        ) { transaction_type }
      }`,
      { accountId: row.account_id, ref: row.id }
    );
    const types = (res.account_transactions ?? []).map(
      (t) => t.transaction_type
    );
    return {
      held: types.includes('hold'),
      released: types.includes('release'),
      captured: types.includes('withdrawal'),
    };
  }

  /** Reserve funds (available -> withheld), idempotent per request. */
  private async reserve(row: WithdrawalRequestRow): Promise<boolean> {
    const result = await this.accounts.registerHoldIfNotExists({
      accountId: row.account_id,
      amount: Number(row.amount),
      referenceId: row.id,
      memo: `Withdrawal request hold - ${row.id}`,
      idempotencyKey: holdKey(row.id),
    });
    return result.success;
  }

  /** Release reserved funds back to available, only if this request holds them. */
  private async releaseReservation(
    row: WithdrawalRequestRow
  ): Promise<boolean> {
    const state = await this.ledgerState(row);
    if (!state.held || state.released || state.captured) return true;
    const result = await this.accounts.registerReleaseIfNotExists({
      accountId: row.account_id,
      amount: Number(row.amount),
      referenceId: row.id,
      memo: `Withdrawal request release - ${row.id}`,
      idempotencyKey: releaseKey(row.id),
    });
    if (!result.success) {
      this.logger.error(
        `withdrawal_request_release_failed id=${row.id}: ${result.error}`
      );
    }
    return result.success;
  }

  /**
   * A pending request whose reservation never completed (crash between insert
   * and hold) is reserved again if funds allow, otherwise cancelled. Only runs
   * after a grace period so it never races the creating call.
   */
  private async reconcileReservation(
    row: WithdrawalRequestRow
  ): Promise<WithdrawalRequestRow> {
    if (row.status !== 'pending') {
      if (row.status === 'rejected' || row.status === 'cancelled') {
        await this.releaseReservation(row);
      }
      return row;
    }
    if (Date.now() - new Date(row.created_at).getTime() < RESERVATION_GRACE_MS)
      return row;
    const state = await this.ledgerState(row);
    if (state.held) return row;
    if (await this.reserve(row)) return row;
    const cancelled = await this.casStatus(row.id, ['pending'], {
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      admin_note: 'Automatically cancelled: funds could not be reserved',
    });
    return cancelled ?? (await this.getById(row.id)) ?? row;
  }

  private async casStatus(
    id: string,
    from: WithdrawalRequestStatus[],
    set: Record<string, unknown>
  ): Promise<WithdrawalRequestRow | null> {
    const res = await this.hasura.executeMutation<{
      update_withdrawal_requests: { returning: WithdrawalRequestRow[] };
    }>(
      `mutation WithdrawalRequestCas($id: uuid!, $from: [String!]!, $set: withdrawal_requests_set_input!) {
        update_withdrawal_requests(
          where: { id: { _eq: $id }, status: { _in: $from } }
          _set: $set
        ) { returning { ${REQUEST_FIELDS} } }
      }`,
      { id, from, set }
    );
    return res.update_withdrawal_requests?.returning?.[0] ?? null;
  }

  // ---------------------------------------------------------------- user actions

  async create(
    userId: string,
    input: CreateWithdrawalRequestInput
  ): Promise<WithdrawalRequestRow> {
    const amount = round2(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw bad('INVALID_AMOUNT', 'Enter a valid amount');
    }
    if (amount < MANUAL_WITHDRAWAL_MIN_AMOUNT) {
      throw bad(
        'MIN_WITHDRAW_AMOUNT',
        `Withdrawal amount must be greater than or equal to ${MANUAL_WITHDRAWAL_MIN_AMOUNT}`,
        {
          minAmount: MANUAL_WITHDRAWAL_MIN_AMOUNT,
        }
      );
    }
    const method = String(input.payoutMethod ?? '').trim();
    if (!(WITHDRAWAL_PAYOUT_METHODS as readonly string[]).includes(method)) {
      throw bad('INVALID_PAYOUT_METHOD', 'Choose a payout method');
    }
    const details = String(input.payoutDetails ?? '').trim();
    if (details.length < 3 || details.length > 500) {
      throw bad(
        'INVALID_PAYOUT_DETAILS',
        'Enter the account or payout details (3 to 500 characters)'
      );
    }
    const note =
      input.note == null
        ? null
        : String(input.note).trim().slice(0, 500) || null;
    const idem = input.idempotencyKey
      ? String(input.idempotencyKey).trim().slice(0, 100)
      : null;

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        String(input.accountId ?? '')
      )
    ) {
      throw bad('ACCOUNT_REQUIRED', 'Account is required');
    }
    const account = await this.getOwnedAccount(userId, input.accountId);

    if (idem) {
      const existing = await this.findByIdempotencyKey(userId, idem);
      if (existing) return this.replayExisting(existing, account.id, amount);
    }

    const { mode, countryCode } = await this.resolvePayoutModeForUser(userId);
    if (mode !== 'manual_request') {
      throw bad(
        'AUTOMATED_PAYOUT_AVAILABLE',
        'Withdrawals in your market use the standard withdrawal flow',
        { mode }
      );
    }
    // No account phone is required for a manual request: the payout details carry
    // whatever the chosen method needs (a phone only for a mobile wallet payout).
    if (method === 'mobile_wallet' && details.replace(/\D/g, '').length < 8) {
      throw bad(
        'PAYOUT_PHONE_REQUIRED',
        'Enter the mobile wallet phone number in the payout details'
      );
    }
    await this.assertPin(account.id, input.withdrawalPin);

    if (Number(account.available_balance) < amount) {
      throw bad('INSUFFICIENT_FUNDS', 'Insufficient funds', {
        available: Number(account.available_balance),
        currency: account.currency,
      });
    }

    let row: WithdrawalRequestRow;
    try {
      const res = await this.hasura.executeMutation<{
        insert_withdrawal_requests_one: WithdrawalRequestRow;
      }>(
        `mutation InsertWithdrawalRequest($object: withdrawal_requests_insert_input!) {
          insert_withdrawal_requests_one(object: $object) { ${REQUEST_FIELDS} }
        }`,
        {
          object: {
            account_id: account.id,
            user_id: userId,
            amount,
            currency: account.currency,
            country_code: countryCode,
            payout_method: method,
            payout_details: details,
            note,
            status: 'pending',
            idempotency_key: idem,
          },
        }
      );
      row = res.insert_withdrawal_requests_one;
    } catch (error: any) {
      if (idem && /unique|duplicate/i.test(String(error?.message ?? error))) {
        const existing = await this.findByIdempotencyKey(userId, idem);
        if (existing) return this.replayExisting(existing, account.id, amount);
      }
      throw error;
    }

    const reserved = await this.reserve(row);
    if (reserved) {
      // A cancel/reject that landed between the insert and the hold saw no hold to
      // release. Re-read and release now so a closed request never keeps funds.
      const fresh = await this.getById(row.id);
      if (
        !fresh ||
        fresh.status === 'cancelled' ||
        fresh.status === 'rejected'
      ) {
        await this.releaseReservation(fresh ?? row);
        if (!fresh) {
          throw bad('INSUFFICIENT_FUNDS', 'Insufficient funds', {
            currency: account.currency,
          });
        }
        return fresh;
      }
      row = fresh;
    }
    if (!reserved) {
      // Lost the funds race (or hold failed): remove the request so nothing is left unreserved.
      await this.hasura.executeMutation(
        `mutation DeleteUnreservedWithdrawalRequest($id: uuid!) {
          delete_withdrawal_requests(where: { id: { _eq: $id }, status: { _eq: "pending" } }) { affected_rows }
        }`,
        { id: row.id }
      );
      throw bad('INSUFFICIENT_FUNDS', 'Insufficient funds', {
        currency: account.currency,
      });
    }

    void this.notifications
      .notifyAdminsWithdrawalRequestCreated({
        requestId: row.id,
        amount,
        currency: account.currency,
        countryCode,
      })
      .catch(() => undefined);
    void this.notifyUser(row, 'pending');
    return row;
  }

  private async replayExisting(
    existing: WithdrawalRequestRow,
    accountId: string,
    amount: number
  ) {
    if (
      existing.account_id !== accountId ||
      Number(existing.amount) !== amount
    ) {
      throw new ConflictException({
        success: false,
        error: 'IDEMPOTENCY_KEY_REUSED',
        message:
          'This idempotency key was already used for a different request',
      });
    }
    if (existing.status === 'pending') {
      // The first attempt may have died between the insert and the hold.
      const state = await this.ledgerState(existing);
      if (!state.held && !(await this.reserve(existing))) {
        const cancelled = await this.casStatus(existing.id, ['pending'], {
          status: 'cancelled',
          cancelled_at: new Date().toISOString(),
          admin_note: 'Automatically cancelled: funds could not be reserved',
        });
        if (cancelled) {
          throw bad('INSUFFICIENT_FUNDS', 'Insufficient funds', {
            currency: existing.currency,
          });
        }
        return (await this.getById(existing.id)) ?? existing;
      }
      const fresh = (await this.getById(existing.id)) ?? existing;
      if (fresh.status === 'cancelled' || fresh.status === 'rejected') {
        await this.releaseReservation(fresh);
      }
      return fresh;
    }
    if (existing.status === 'cancelled' || existing.status === 'rejected') {
      await this.releaseReservation(existing);
    }
    return existing;
  }

  private async findByIdempotencyKey(userId: string, key: string) {
    const res = await this.hasura.executeQuery<{
      withdrawal_requests: WithdrawalRequestRow[];
    }>(
      `query WithdrawalRequestByIdem($userId: uuid!, $key: String!) {
        withdrawal_requests(where: { user_id: { _eq: $userId }, idempotency_key: { _eq: $key } }, limit: 1) {
          ${REQUEST_FIELDS}
        }
      }`,
      { userId, key }
    );
    return res.withdrawal_requests?.[0] ?? null;
  }

  private async assertPin(
    accountId: string,
    provided: string | null | undefined
  ) {
    const pinState =
      await this.accounts.getBusinessWithdrawalPinStateByAccountId(accountId);
    if (!pinState?.enabled) return;
    const pin = String(provided ?? '').trim();
    if (!/^\d{4}$/.test(pin) || !pinState.hash) {
      throw new HttpException(
        {
          success: false,
          error: 'WITHDRAWAL_PIN_REQUIRED',
          message: 'Withdrawal PIN is required',
        },
        HttpStatus.FORBIDDEN
      );
    }
    if (!this.pinService.verifyPin(pinState.businessId, pin, pinState.hash)) {
      throw new HttpException(
        {
          success: false,
          error: 'INVALID_WITHDRAWAL_PIN',
          message: 'Invalid withdrawal PIN',
        },
        HttpStatus.FORBIDDEN
      );
    }
  }

  async cancelByUser(
    userId: string,
    id: string
  ): Promise<WithdrawalRequestRow> {
    const row = await this.getById(id);
    if (!row || row.user_id !== userId) {
      throw new NotFoundException({
        success: false,
        error: 'REQUEST_NOT_FOUND',
      });
    }
    if (row.status === 'cancelled') {
      // Retry after an interrupted cancel: make sure the reservation is released.
      await this.releaseReservation(row);
      return row;
    }
    if (row.status !== 'pending') {
      throw new ConflictException({
        success: false,
        error: 'REQUEST_NOT_PENDING',
        message: 'Only pending requests can be cancelled',
        data: { status: row.status },
      });
    }
    const updated = await this.casStatus(id, ['pending'], {
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
    });
    if (!updated) {
      throw new ConflictException({
        success: false,
        error: 'REQUEST_NOT_PENDING',
        message: 'Only pending requests can be cancelled',
      });
    }
    await this.releaseReservation(updated);
    void this.notifyUser(updated, 'cancelled');
    return (await this.getById(id)) ?? updated;
  }

  // ---------------------------------------------------------------- admin actions

  async approve(
    adminUserId: string,
    id: string,
    scope?: GeoScope
  ): Promise<WithdrawalRequestRow> {
    const row = await this.requireRow(id, scope);
    if (row.status === 'approved') return row;
    const reconciled = await this.reconcileReservation(row);
    if (reconciled.status === 'pending') {
      const state = await this.ledgerState(reconciled);
      if (!state.held) {
        throw new ConflictException({
          success: false,
          error: 'FUNDS_NOT_RESERVED',
          message: 'Funds are not reserved for this request yet',
        });
      }
    }
    const updated = await this.casStatus(id, ['pending'], {
      status: 'approved',
      approved_at: new Date().toISOString(),
      approved_by_user_id: adminUserId,
    });
    if (!updated) {
      const fresh = await this.requireRow(id);
      if (fresh.status === 'approved') return fresh;
      throw new ConflictException({
        success: false,
        error: 'INVALID_STATUS',
        data: { status: fresh.status },
      });
    }
    void this.notifyUser(updated, 'approved');
    return updated;
  }

  async reject(
    adminUserId: string,
    id: string,
    reason: string,
    scope?: GeoScope
  ): Promise<WithdrawalRequestRow> {
    const cleanReason = String(reason ?? '').trim();
    if (cleanReason.length < 3 || cleanReason.length > 1000) {
      throw bad(
        'REJECTION_REASON_REQUIRED',
        'Enter a reason (3 to 1000 characters)'
      );
    }
    await this.requireRow(id, scope);
    const updated = await this.casStatus(id, ['pending', 'approved'], {
      status: 'rejected',
      rejected_at: new Date().toISOString(),
      rejected_by_user_id: adminUserId,
      rejection_reason: cleanReason,
    });
    if (!updated) {
      const fresh = await this.requireRow(id);
      if (fresh.status === 'rejected') {
        // Retry after an interrupted reject: make sure the reservation is released.
        await this.releaseReservation(fresh);
        return fresh;
      }
      throw new ConflictException({
        success: false,
        error: 'INVALID_STATUS',
        data: { status: fresh.status },
      });
    }
    await this.releaseReservation(updated);
    void this.notifyUser(updated, 'rejected');
    return (await this.getById(id)) ?? updated;
  }

  /**
   * Marks an approved request paid after the admin sent the money off-platform.
   * The approved -> paid CAS elects a single winner; the capture (withheld
   * debited + 'withdrawal' ledger row) is idempotent, so a retry after a crash
   * between the CAS and the capture completes it without paying twice.
   */
  async markPaid(
    adminUserId: string,
    id: string,
    reference: string,
    note?: string | null,
    scope?: GeoScope
  ): Promise<WithdrawalRequestRow> {
    const ref = String(reference ?? '').trim();
    if (ref.length < 2 || ref.length > 200) {
      throw bad(
        'PAYMENT_REFERENCE_REQUIRED',
        'Enter the payment reference (2 to 200 characters)'
      );
    }
    const adminNote =
      note == null ? null : String(note).trim().slice(0, 1000) || null;
    let row = await this.requireRow(id, scope);
    let transitioned = false;
    if (row.status === 'approved') {
      const state = await this.ledgerState(row);
      if (!state.held || state.released) {
        throw new ConflictException({
          success: false,
          error: 'FUNDS_NOT_RESERVED',
          message:
            'Reserved funds are missing for this request; reconcile before marking paid',
        });
      }
      const updated = await this.casStatus(id, ['approved'], {
        status: 'paid',
        paid_at: new Date().toISOString(),
        paid_by_user_id: adminUserId,
        payment_reference: ref,
        ...(adminNote ? { admin_note: adminNote } : {}),
      });
      if (updated) {
        row = updated;
        transitioned = true;
      } else {
        row = await this.requireRow(id);
      }
    }
    if (row.status !== 'paid') {
      throw new ConflictException({
        success: false,
        error: 'INVALID_STATUS',
        message: 'Only approved requests can be marked paid',
        data: { status: row.status },
      });
    }
    const captured = await this.accounts.captureHoldAsWithdrawalIfNotExists({
      accountId: row.account_id,
      amount: Number(row.amount),
      referenceId: row.id,
      memo: `Manual withdrawal request paid - ${row.payment_reference ?? ref}`,
      idempotencyKey: captureKey(row.id),
    });
    if (!captured.success) {
      this.logger.error(
        `withdrawal_request_capture_failed id=${row.id}: ${captured.error}`
      );
      throw new HttpException(
        {
          success: false,
          error: 'LEDGER_CAPTURE_FAILED',
          message:
            'Request marked paid but the wallet debit failed; retry to complete it',
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    if (transitioned) void this.notifyUser(row, 'paid');
    return (await this.getById(id)) ?? row;
  }

  private async requireRow(
    id: string,
    scope?: GeoScope
  ): Promise<WithdrawalRequestRow> {
    const row = await this.getById(id);
    if (!row || !scopeAllows(scope, row.country_code)) {
      throw new NotFoundException({
        success: false,
        error: 'REQUEST_NOT_FOUND',
      });
    }
    return row;
  }

  private async notifyUser(
    row: WithdrawalRequestRow,
    status: WithdrawalRequestStatus
  ) {
    try {
      await this.notifications.notifyWithdrawalRequestStatus({
        userId: row.user_id,
        requestId: row.id,
        status,
        amount: Number(row.amount),
        currency: row.currency,
        reason: status === 'rejected' ? row.rejection_reason : null,
        reference: status === 'paid' ? row.payment_reference : null,
      });
    } catch (error: any) {
      this.logger.warn(
        `withdrawal_request_notify_failed id=${row.id}: ${
          error?.message ?? error
        }`
      );
    }
  }
}

/** Countries a scoped admin may act on (whole-country grants and state grants). */
function scopeCountries(scope?: GeoScope): string[] | null {
  if (!scope || scope.all) return null;
  const set = new Set<string>([
    ...scope.countries.map((c) => c.toUpperCase()),
    ...scope.states.map((s) => s.countryCode.toUpperCase()),
  ]);
  return [...set];
}

function scopeAllows(
  scope: GeoScope | undefined,
  countryCode: string | null
): boolean {
  const scoped = scopeCountries(scope);
  if (!scoped) return true;
  return !!countryCode && scoped.includes(countryCode.toUpperCase());
}
