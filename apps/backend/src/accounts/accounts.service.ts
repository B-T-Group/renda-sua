import { Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';

export interface TransactionRequest {
  accountId: string;
  amount: number;
  transactionType:
    | 'deposit'
    | 'withdrawal'
    | 'hold'
    | 'release'
    | 'transfer'
    | 'payment'
    | 'refund'
    | 'fee'
    | 'adjustment'
    | 'exchange'
    | 'cash_advance'
    | 'cash_advance_repayment';
  memo?: string;
  referenceId?: string;
  /** Skip the available-balance floor. Used when HQ funds a scheduled stipend. */
  allowNegative?: boolean;
  /** Facility cap. Required for cash_advance so concurrent draws cannot exceed it. */
  maxCashAdvanceDebt?: number;
  /**
   * When true, deposits credit available balance only and do not repay cash
   * advance. Used for order / claim_order / order-deposit so funds stay
   * available to hold.
   */
  skipCashAdvanceRepayment?: boolean;
  /**
   * Once-only key (account_transactions.idempotency_key, UNIQUE). When set, a second
   * call with the same *primary* key is a no-op that returns
   * `{ success: true, alreadyExists: true }` and never moves balances twice.
   * A sibling `${key}:repay` row only means cash-advance repayment already ran;
   * the remainder deposit still uses the primary key.
   */
  idempotencyKey?: string;
}

/**
 * Reference-deduped ledger entry. `idempotencyKey` (optional) is also written to
 * the UNIQUE account_transactions.idempotency_key, so two concurrent callers that
 * both pass the reference check still produce one row (the loser's balance move
 * is reverted).
 */
export type LedgerEntryIfNotExistsRequest = Pick<
  TransactionRequest,
  'accountId' | 'amount' | 'memo' | 'referenceId' | 'idempotencyKey'
>;

export interface TransactionResult {
  success: boolean;
  transactionId?: string;
  /** True when the primary `idempotencyKey` (or a full-amount `:repay`) already settled. */
  alreadyExists?: boolean;
  newBalance?: {
    available: number;
    withheld: number;
    total: number;
    cashAdvance: number;
  };
  error?: string;
}

export interface WithdrawalRegistrationResult extends TransactionResult {
  alreadyExists?: boolean;
}

export type IdempotentTransactionResult = WithdrawalRegistrationResult;

@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(private readonly hasuraSystemService: HasuraSystemService) {}

  async getBusinessWithdrawalPinStateByAccountId(accountId: string): Promise<{
    businessId: string;
    enabled: boolean;
    hash: string | null;
  } | null> {
    const account = await this.getAccountById(accountId);
    if (!account?.user_id) return null;

    const query = `
      query GetBusinessWithdrawalPinState($userId: uuid!) {
        businesses(where: { user_id: { _eq: $userId } }, limit: 1) {
          id
          withdrawal_pin_enabled
          withdrawal_pin_hashed
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      userId: account.user_id,
    });
    const business = (result.businesses || [])[0];
    if (!business?.id) return null;
    return {
      businessId: business.id,
      enabled: business.withdrawal_pin_enabled === true,
      hash: typeof business.withdrawal_pin_hashed === 'string' ? business.withdrawal_pin_hashed : null,
    };
  }

  async getWithdrawalConfig(accountId: string): Promise<{ requirePin: boolean }> {
    const account = await this.getAccountById(accountId);
    if (!account?.user_id) return { requirePin: false };

    const businessQuery = `
      query GetBusinessWithdrawalPinEnabled($userId: uuid!) {
        businesses(where: { user_id: { _eq: $userId } }, limit: 1) {
          id
          withdrawal_pin_enabled
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(businessQuery, {
      userId: account.user_id,
    });
    const business = (result.businesses || [])[0];
    return { requirePin: business?.withdrawal_pin_enabled === true };
  }

  /**
   * Register a transaction and update account balances based on transaction type
   */
  async registerTransaction(
    request: TransactionRequest
  ): Promise<TransactionResult> {
    try {
      // Validate input
      if (!request.accountId || request.amount == null || !request.transactionType) {
        return {
          success: false,
          error:
            'Missing required fields: accountId, amount, or transactionType',
        };
      }

      // Do not register hold or release when amount is 0 (no-op, success)
      if (
        (request.transactionType === 'hold' || request.transactionType === 'release') &&
        request.amount === 0
      ) {
        return { success: true };
      }

      if (request.amount <= 0) {
        return {
          success: false,
          error: 'Amount must be greater than 0',
        };
      }

      const keyed = request.idempotencyKey
        ? await this.lookupIdempotentRows(request.idempotencyKey)
        : undefined;
      if (keyed?.primary) {
        return {
          success: true,
          transactionId: keyed.primary.id,
          alreadyExists: true,
        };
      }

      // Get current account details
      const account = await this.getAccountById(request.accountId);
      if (!account) {
        return {
          success: false,
          error: 'Account not found',
        };
      }

      if (request.transactionType === 'deposit') {
        if (!request.skipCashAdvanceRepayment) {
          const repaid = await this.repayAdvanceOnDeposit(
            request,
            account,
            keyed?.repay
          );
          if (repaid) return repaid;
        }
      }

      if (request.transactionType === 'cash_advance') {
        return this.applyCashAdvanceDraw(request);
      }

      return this.applyLedgerEntry(request, account);
    } catch (error: any) {
      return {
        success: false,
        error: error.message || 'Failed to register transaction',
      };
    }
  }

  private async applyLedgerEntry(
    request: TransactionRequest,
    account: any
  ): Promise<TransactionResult> {
    const { balanceUpdate } = this.determineTransactionType(
      request.transactionType,
      request.amount
    );
    // Fast reject on the snapshot we just read (saves a mutation). The guarded
    // atomic update below is the authority: the snapshot may already be stale.
    if (!this.hasSufficientFunds(account, balanceUpdate, request)) {
      return { success: false, error: 'Insufficient funds for this transaction' };
    }
    const applied = await this.applyBalanceDelta(
      request.accountId,
      balanceUpdate,
      this.balanceGuard(balanceUpdate, request)
    );
    if (!applied) {
      return { success: false, error: 'Insufficient funds for this transaction' };
    }
    try {
      const transactionId = await this.insertTransaction(request);
      if (transactionId === null) {
        // Lost the once-only race: another call already wrote this idempotency key.
        await this.revertBalanceDelta(request.accountId, balanceUpdate);
        return { success: true, alreadyExists: true };
      }
      return { success: true, transactionId, newBalance: applied };
    } catch (error: any) {
      await this.revertBalanceDelta(request.accountId, balanceUpdate);
      return {
        success: false,
        error: error?.message || 'Failed to register transaction',
      };
    }
  }

  /**
   * Hasura `where` that encodes the funds check so it is evaluated by Postgres
   * in the same statement as the increment (no check-then-act window).
   * Mirrors hasSufficientFunds.
   */
  private balanceGuard(
    balanceUpdate: { available: number; withheld: number; cashAdvance: number },
    request: TransactionRequest
  ): Record<string, unknown> {
    const guard: Record<string, unknown> = {};
    const type = request.transactionType;
    if (type === 'cash_advance_repayment') {
      guard.cash_advance_balance = { _lte: -balanceUpdate.cashAdvance };
      return guard;
    }
    if (balanceUpdate.available < 0 && (type === 'hold' || !request.allowNegative)) {
      guard.available_balance = { _gte: Math.abs(balanceUpdate.available) };
    }
    if (balanceUpdate.withheld < 0) {
      guard.withheld_balance = { _gte: Math.abs(balanceUpdate.withheld) };
    }
    return guard;
  }

  /** Atomic guarded increment; returns the resulting balances or null when the guard fails. */
  private async applyBalanceDelta(
    accountId: string,
    balanceUpdate: { available: number; withheld: number; cashAdvance: number },
    guard: Record<string, unknown>
  ): Promise<NonNullable<TransactionResult['newBalance']> | null> {
    const result = await this.hasuraSystemService.executeMutation(
      APPLY_BALANCE_DELTA,
      {
        where: { id: { _eq: accountId }, ...guard },
        inc: {
          available_balance: balanceUpdate.available,
          withheld_balance: balanceUpdate.withheld,
          cash_advance_balance: balanceUpdate.cashAdvance,
        },
      }
    );
    const row = result?.update_accounts?.returning?.[0];
    return row ? balancesFromAccount(row) : null;
  }

  /** Compensation when the ledger row could not be written after the balance moved. */
  private async revertBalanceDelta(
    accountId: string,
    balanceUpdate: { available: number; withheld: number; cashAdvance: number }
  ): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(APPLY_BALANCE_DELTA, {
        where: { id: { _eq: accountId } },
        inc: {
          available_balance: -balanceUpdate.available,
          withheld_balance: -balanceUpdate.withheld,
          cash_advance_balance: -balanceUpdate.cashAdvance,
        },
      });
    } catch (error: any) {
      // Balance moved without a ledger row and the revert failed: needs manual reconciliation.
      this.logger.error(
        `ledger_revert_failed account=${accountId} delta=${JSON.stringify(balanceUpdate)}: ${error?.message}`
      );
    }
  }

  async hasTransactionForReference(
    request: Pick<
      TransactionRequest,
      'accountId' | 'transactionType' | 'referenceId'
    >
  ): Promise<boolean> {
    if (!request.referenceId) return false;
    const query = `
      query HasAccountTransaction(
        $accountId: uuid!
        $transactionType: transaction_type_enum!
        $referenceId: uuid!
      ) {
        account_transactions(
          where: {
            account_id: { _eq: $accountId }
            transaction_type: { _eq: $transactionType }
            reference_id: { _eq: $referenceId }
          }
          limit: 1
        ) { id }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      accountId: request.accountId,
      transactionType: request.transactionType,
      referenceId: request.referenceId,
    });
    return (result.account_transactions?.length ?? 0) > 0;
  }

  /**
   * Idempotent withdrawal: skips registerTransaction when a withdrawal already
   * exists for the same account + referenceId.
   */
  async registerWithdrawalIfNotExists(
    request: Pick<
      TransactionRequest,
      'accountId' | 'amount' | 'memo' | 'referenceId' | 'idempotencyKey'
    >
  ): Promise<WithdrawalRegistrationResult> {
    return this.registerLedgerEntryIfNotExists(request, 'withdrawal');
  }

  async registerDepositIfNotExists(
    request: Pick<
      TransactionRequest,
      | 'accountId'
      | 'amount'
      | 'memo'
      | 'referenceId'
      | 'skipCashAdvanceRepayment'
      | 'idempotencyKey'
    >
  ): Promise<IdempotentTransactionResult> {
    if (!request.referenceId) {
      return { success: false, error: 'referenceId is required' };
    }
    const remaining = await this.unappliedDepositAmount(
      request.accountId,
      request.referenceId,
      request.amount
    );
    if (remaining <= 0) return { success: true, alreadyExists: true };
    const result = await this.registerTransaction({
      ...request,
      amount: remaining,
      transactionType: 'deposit',
    });
    if (!result.success) {
      const stillOpen = await this.unappliedDepositAmount(
        request.accountId,
        request.referenceId,
        request.amount
      );
      if (stillOpen <= 0) return { success: true, alreadyExists: true };
    }
    return { ...result, alreadyExists: false };
  }

  private async unappliedDepositAmount(
    accountId: string,
    referenceId: string,
    amount: number
  ): Promise<number> {
    const applied = await this.sumAppliedDeposit(accountId, referenceId);
    return Number((amount - applied).toFixed(2));
  }

  private async sumAppliedDeposit(
    accountId: string,
    referenceId: string
  ): Promise<number> {
    const query = `
      query SumAppliedDeposit($accountId: uuid!, $referenceId: uuid!) {
        account_transactions(
          where: {
            account_id: { _eq: $accountId }
            reference_id: { _eq: $referenceId }
            transaction_type: { _in: ["deposit", "cash_advance_repayment"] }
          }
        ) { amount }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      accountId,
      referenceId,
    });
    const rows = result.account_transactions ?? [];
    return rows.reduce(
      (sum: number, row: { amount?: number }) => sum + Number(row.amount || 0),
      0
    );
  }

  private async repayAdvanceOnDeposit(
    request: TransactionRequest,
    account: {
      cash_advance_balance?: number;
      available_balance?: number;
      withheld_balance?: number;
    },
    existingRepay?: { id: string; amount: number }
  ): Promise<TransactionResult | null> {
    if (existingRepay) {
      return this.resumeKeyedDepositAfterRepay(request, account, existingRepay);
    }
    const debt = Number(account.cash_advance_balance ?? 0);
    if (debt >= 0) return null;
    const repay = Math.min(request.amount, Math.abs(debt));
    const remainder = Number((request.amount - repay).toFixed(2));
    const repayment = await this.applyLedgerEntry(
      {
        ...request,
        idempotencyKey: request.idempotencyKey
          ? this.repaymentIdempotencyKey(request.idempotencyKey)
          : undefined,
        amount: repay,
        transactionType: 'cash_advance_repayment',
        memo: `Cash advance repayment${request.memo ? ` - ${request.memo}` : ''}`,
      },
      account
    );
    if (!repayment.success || remainder <= 0) return repayment;
    const refreshed = {
      ...account,
      cash_advance_balance: repayment.newBalance?.cashAdvance ?? 0,
      available_balance: repayment.newBalance?.available ?? account.available_balance,
      withheld_balance: repayment.newBalance?.withheld ?? account.withheld_balance,
    };
    return this.applyLedgerEntry(
      { ...request, amount: remainder, transactionType: 'deposit' },
      refreshed
    );
  }

  async registerHoldIfNotExists(
    request: LedgerEntryIfNotExistsRequest
  ): Promise<IdempotentTransactionResult> {
    return this.registerLedgerEntryIfNotExists(request, 'hold');
  }

  async registerReleaseIfNotExists(
    request: LedgerEntryIfNotExistsRequest
  ): Promise<IdempotentTransactionResult> {
    return this.registerLedgerEntryIfNotExists(request, 'release');
  }

  async registerPaymentIfNotExists(
    request: LedgerEntryIfNotExistsRequest
  ): Promise<IdempotentTransactionResult> {
    return this.registerLedgerEntryIfNotExists(request, 'payment');
  }

  /**
  * Settles a hold by debiting the withheld balance directly (withheld -= amount)
  * and writing a 'withdrawal' ledger row, without passing the funds back through
  * the available balance (release + withdrawal leaves a window where the
  * reserved funds could be spent). Idempotent on referenceId + 'withdrawal'.
  * Only call for a hold this reference owns and that was not released.
  */
  async captureHoldAsWithdrawalIfNotExists(
    request: LedgerEntryIfNotExistsRequest
  ): Promise<IdempotentTransactionResult> {
    if (!request.referenceId) {
      return { success: false, error: 'referenceId is required' };
    }
    if (!(request.amount > 0)) {
      return { success: false, error: 'Amount must be greater than 0' };
    }
    const lookup = {
      accountId: request.accountId,
      transactionType: 'withdrawal' as const,
      referenceId: request.referenceId,
    };
    if (await this.hasTransactionForReference(lookup)) {
      return { success: true, alreadyExists: true };
    }
    const delta = { available: 0, withheld: -request.amount, cashAdvance: 0 };
    const applied = await this.applyBalanceDelta(request.accountId, delta, {
      withheld_balance: { _gte: request.amount },
    });
    if (!applied) {
      if (await this.hasTransactionForReference(lookup)) {
        return { success: true, alreadyExists: true };
      }
      return { success: false, error: 'Reserved funds not found for this hold' };
    }
    try {
      const transactionId = await this.insertTransaction({
        accountId: request.accountId,
        amount: request.amount,
        transactionType: 'withdrawal',
        memo: request.memo,
        referenceId: request.referenceId,
        idempotencyKey: request.idempotencyKey,
      });
      if (transactionId === null) {
        await this.revertBalanceDelta(request.accountId, delta);
        return { success: true, alreadyExists: true };
      }
      return { success: true, transactionId, alreadyExists: false, newBalance: applied };
    } catch (error: any) {
      await this.revertBalanceDelta(request.accountId, delta);
      if (await this.hasTransactionForReference(lookup)) {
        return { success: true, alreadyExists: true };
      }
      return {
        success: false,
        error: error?.message || 'Failed to capture hold',
      };
    }
  }

  private async registerLedgerEntryIfNotExists(
    request: LedgerEntryIfNotExistsRequest,
    transactionType: 'deposit' | 'withdrawal' | 'hold' | 'release' | 'payment'
  ): Promise<IdempotentTransactionResult> {
    if (!request.referenceId) {
      return { success: false, error: 'referenceId is required' };
    }
    const alreadyExists = await this.hasTransactionForReference({
      accountId: request.accountId,
      transactionType,
      referenceId: request.referenceId,
    });
    if (alreadyExists) {
      return { success: true, alreadyExists: true };
    }
    const result = await this.registerTransaction({
      accountId: request.accountId,
      amount: request.amount,
      transactionType,
      memo: request.memo,
      referenceId: request.referenceId,
      idempotencyKey: request.idempotencyKey,
    });
    if (!result.success) {
      const raced = await this.hasTransactionForReference({
        accountId: request.accountId,
        transactionType,
        referenceId: request.referenceId,
      });
      if (raced) {
        return { success: true, alreadyExists: true };
      }
    }
    return { ...result, alreadyExists: false };
  }

  /**
   * Determine if transaction is credit/debit and calculate balance updates
   */
  private determineTransactionType(
    transactionType: string,
    amount: number
  ): {
    isCredit: boolean;
    balanceUpdate: { available: number; withheld: number; cashAdvance: number };
  } {
    const balanceUpdate = { available: 0, withheld: 0, cashAdvance: 0 };

    switch (transactionType) {
      case 'deposit':
      case 'refund':
      case 'exchange':
        return {
          isCredit: true,
          balanceUpdate: { ...balanceUpdate, available: amount },
        };

      case 'withdrawal':
      case 'payment':
      case 'fee':
        return {
          isCredit: false,
          balanceUpdate: { ...balanceUpdate, available: -amount },
        };

      case 'hold':
        return {
          isCredit: false,
          balanceUpdate: { available: -amount, withheld: amount, cashAdvance: 0 },
        };

      case 'release':
        return {
          isCredit: true,
          balanceUpdate: { available: amount, withheld: -amount, cashAdvance: 0 },
        };

      case 'transfer':
        // Transfer affects available balance (debit from source, credit to destination)
        return {
          isCredit: false,
          balanceUpdate: { ...balanceUpdate, available: -amount },
        };

      case 'adjustment':
        return {
          isCredit: amount > 0,
          balanceUpdate: { ...balanceUpdate, available: amount },
        };

      case 'cash_advance':
        return {
          isCredit: true,
          balanceUpdate: { available: amount, withheld: 0, cashAdvance: -amount },
        };

      case 'cash_advance_repayment':
        return {
          isCredit: false,
          balanceUpdate: { available: 0, withheld: 0, cashAdvance: amount },
        };

      default:
        throw new Error(`Unsupported transaction type: ${transactionType}`);
    }
  }

  /**
   * Check if account has sufficient funds for debit transaction
   */
  private hasSufficientFunds(
    account: any,
    balanceUpdate: { available: number; withheld: number; cashAdvance: number },
    request: TransactionRequest
  ): boolean {
    const transactionType = request.transactionType;
    if (transactionType === 'cash_advance_repayment') {
      return Math.abs(Number(account.cash_advance_balance ?? 0)) >= balanceUpdate.cashAdvance;
    }
    if (transactionType === 'hold') {
      return account.available_balance >= Math.abs(balanceUpdate.available);
    }
    if (transactionType === 'release') {
      return account.withheld_balance >= Math.abs(balanceUpdate.withheld);
    }
    if (balanceUpdate.available < 0) {
      if (request.allowNegative) return true;
      return account.available_balance >= Math.abs(balanceUpdate.available);
    }

    // For other transactions that decrease withheld balance, check withheld balance
    if (balanceUpdate.withheld < 0) {
      return account.withheld_balance >= Math.abs(balanceUpdate.withheld);
    }

    return true;
  }

  private repaymentIdempotencyKey(key: string): string {
    return `${key}:repay`;
  }

  private async lookupIdempotentRows(key: string): Promise<{
    primary?: { id: string };
    repay?: { id: string; amount: number };
  }> {
    const repayKey = this.repaymentIdempotencyKey(key);
    const result = await this.hasuraSystemService.executeQuery(
      `query FindTransactionByIdempotencyKey($keys: [String!]!) {
        account_transactions(where: { idempotency_key: { _in: $keys } }, limit: 2) {
          id
          amount
          idempotency_key
        }
      }`,
      { keys: [key, repayKey] }
    );
    const rows = result?.account_transactions ?? [];
    const primary = rows.find((row: any) => row.idempotency_key === key);
    const repay = rows.find((row: any) => row.idempotency_key === repayKey);
    return {
      primary: primary ? { id: primary.id } : undefined,
      repay: repay
        ? { id: repay.id, amount: Number(repay.amount) }
        : undefined,
    };
  }

  /** Prior call repaid cash advance (`${key}:repay`) but the remainder deposit never landed. */
  private async resumeKeyedDepositAfterRepay(
    request: TransactionRequest,
    account: {
      cash_advance_balance?: number;
      available_balance?: number;
      withheld_balance?: number;
    },
    existingRepay: { id: string; amount: number }
  ): Promise<TransactionResult> {
    const remainder = Number((request.amount - existingRepay.amount).toFixed(2));
    if (remainder <= 0) {
      return {
        success: true,
        transactionId: existingRepay.id,
        alreadyExists: true,
      };
    }
    return this.applyLedgerEntry(
      { ...request, amount: remainder, transactionType: 'deposit' },
      account
    );
  }

  /**
   * Insert transaction record into database. Returns null only for an idempotent
   * request whose key already exists (ON CONFLICT DO NOTHING).
   */
  private async insertTransaction(
    request: TransactionRequest
  ): Promise<string | null> {
    if (request.idempotencyKey) {
      const result = await this.hasuraSystemService.executeMutation(
        `mutation InsertTransactionIdempotent(
          $accountId: uuid!,
          $amount: numeric!,
          $transactionType: transaction_type_enum!,
          $memo: String,
          $referenceId: uuid,
          $idempotencyKey: String!
        ) {
          insert_account_transactions_one(
            object: {
              account_id: $accountId,
              amount: $amount,
              transaction_type: $transactionType,
              memo: $memo,
              reference_id: $referenceId,
              idempotency_key: $idempotencyKey
            }
            on_conflict: {
              constraint: account_transactions_idempotency_key_key
              update_columns: []
            }
          ) { id }
        }`,
        {
          accountId: request.accountId,
          amount: request.amount,
          transactionType: request.transactionType,
          memo: request.memo || null,
          referenceId: request.referenceId || null,
          idempotencyKey: request.idempotencyKey,
        }
      );
      return result?.insert_account_transactions_one?.id ?? null;
    }
    const mutation = `
      mutation InsertTransaction(
        $accountId: uuid!, 
        $amount: numeric!, 
        $transactionType: transaction_type_enum!, 
        $memo: String, 
        $referenceId: uuid
      ) {
        insert_account_transactions_one(object: {
          account_id: $accountId,
          amount: $amount,
          transaction_type: $transactionType,
          memo: $memo,
          reference_id: $referenceId
        }) {
          id
          account_id
          amount
          transaction_type
          memo
          reference_id
          created_at
        }
      }
    `;

    const result = await this.hasuraSystemService.executeMutation(mutation, {
      accountId: request.accountId,
      amount: request.amount,
      transactionType: request.transactionType,
      memo: request.memo || null,
      referenceId: request.referenceId || null,
    });

    return result.insert_account_transactions_one.id;
  }

  /**
   * Get account by ID
   */
  private async getAccountById(accountId: string): Promise<any> {
    const query = `
      query GetAccountById($accountId: uuid!) {
        accounts_by_pk(id: $accountId) {
          id
          user_id
          currency
          available_balance
          withheld_balance
          cash_advance_balance
          total_balance
          is_active
          created_at
          updated_at
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(query, {
      accountId,
    });

    return result.accounts_by_pk;
  }

  /**
   * Get account transactions for an account
   */
  async getAccountTransactions(
    accountId: string,
    limit = 50,
    offset = 0
  ): Promise<any[]> {
    const query = `
      query GetAccountTransactions($accountId: uuid!, $limit: Int!, $offset: Int!) {
        account_transactions(
          where: { account_id: { _eq: $accountId } },
          order_by: { created_at: desc },
          limit: $limit,
          offset: $offset
        ) {
          id
          account_id
          amount
          transaction_type
          memo
          reference_id
          created_at
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(query, {
      accountId,
      limit,
      offset,
    });

    return result.account_transactions || [];
  }

  async getDepositsByMemoPrefix(
    accountId: string,
    memoPrefix: string,
    limit = 20,
    offset = 0
  ): Promise<Array<{
    id: string;
    amount: number;
    memo: string;
    transaction_type: string;
    reference_id: string | null;
    created_at: string;
  }>> {
    const query = `
      query GetDepositsByMemo($accountId: uuid!, $memoPrefix: String!, $limit: Int!, $offset: Int!) {
        account_transactions(
          where: {
            account_id: { _eq: $accountId }
            memo: { _ilike: $memoPrefix }
            transaction_type: { _in: ["deposit", "cash_advance_repayment"] }
          }
          order_by: { created_at: desc }
          limit: $limit
          offset: $offset
        ) {
          id
          amount
          memo
          transaction_type
          reference_id
          created_at
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery<{
      account_transactions: Array<{
        id: string;
        amount: number;
        memo: string;
        transaction_type: string;
        reference_id: string | null;
        created_at: string;
      }>;
    }>(query, { accountId, memoPrefix: `${memoPrefix}%`, limit, offset });
    return result.account_transactions ?? [];
  }
  async getAccountBalance(accountId: string): Promise<any> {
    const account = await this.getAccountById(accountId);
    if (!account) {
      return null;
    }

    return {
      accountId: account.id,
      currency: account.currency,
      availableBalance: account.available_balance,
      withheldBalance: account.withheld_balance,
      cashAdvanceBalance: account.cash_advance_balance ?? 0,
      totalBalance: account.total_balance,
      isActive: account.is_active,
    };
  }

  async accountBelongsToUser(
    accountId: string,
    userId: string
  ): Promise<boolean> {
    const account = await this.getAccountById(accountId);
    return account?.user_id === userId && account.is_active === true;
  }

  /**
   * Find an existing deposit by account + reference (idempotency helper).
   */
  async findDepositByReference(
    accountId: string,
    referenceId: string
  ): Promise<{ id: string } | null> {
    const query = `
      query FindDepositByReference($accountId: uuid!, $referenceId: uuid!) {
        account_transactions(
          where: {
            account_id: { _eq: $accountId }
            reference_id: { _eq: $referenceId }
            transaction_type: { _in: ["deposit", "cash_advance_repayment"] }
          }
          limit: 1
        ) { id }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      accountId,
      referenceId,
    });
    return result.account_transactions?.[0] ?? null;
  }

  /** Find any deposit with this reference (account-agnostic idempotency). */
  async findDepositByReferenceId(
    referenceId: string
  ): Promise<{ id: string; account_id: string } | null> {
    const query = `
      query FindDepositByReferenceId($referenceId: uuid!) {
        account_transactions(
          where: {
            reference_id: { _eq: $referenceId }
            transaction_type: { _in: ["deposit", "cash_advance_repayment"] }
          }
          limit: 1
        ) { id account_id }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      referenceId,
    });
    return result.account_transactions?.[0] ?? null;
  }

  private async applyCashAdvanceDraw(
    request: TransactionRequest
  ): Promise<TransactionResult> {
    const limit = Number(request.maxCashAdvanceDebt);
    if (!Number.isFinite(limit) || limit <= 0) {
      return { success: false, error: 'Cash-advance limit is required' };
    }
    const claimed = await this.claimCashAdvanceCapacity(
      request.accountId,
      request.amount,
      limit
    );
    if (!claimed) {
      return { success: false, error: 'Draw exceeds the remaining cash-advance limit' };
    }
    return this.persistClaimedCashAdvance(request, claimed);
  }

  private async persistClaimedCashAdvance(
    request: TransactionRequest,
    claimed: NonNullable<TransactionResult['newBalance']>
  ): Promise<TransactionResult> {
    try {
      const transactionId = await this.insertTransaction(request);
      if (transactionId === null) {
        throw new Error('Cash advance does not support idempotency keys');
      }
      return { success: true, transactionId, newBalance: claimed };
    } catch (error: any) {
      await this.releaseCashAdvanceClaim(request.accountId, request.amount);
      return {
        success: false,
        error: error.message || 'Failed to register transaction',
      };
    }
  }

  private async claimCashAdvanceCapacity(
    accountId: string,
    amount: number,
    limit: number
  ): Promise<NonNullable<TransactionResult['newBalance']> | null> {
    const result = await this.hasuraSystemService.executeMutation(
      CLAIM_CASH_ADVANCE,
      {
        accountId,
        amount,
        negAmount: -amount,
        minBalance: cashAdvanceMinBalance(limit, amount),
      }
    );
    const row = result.update_accounts?.returning?.[0];
    return row ? balancesFromAccount(row) : null;
  }

  private async releaseCashAdvanceClaim(
    accountId: string,
    amount: number
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(RELEASE_CASH_ADVANCE, {
      accountId,
      amount: -amount,
      posAmount: amount,
    });
  }
}

export function cashAdvanceMinBalance(limit: number, amount: number): number {
  return Number((-(limit - amount)).toFixed(2));
}

function balancesFromAccount(row: {
  available_balance: number;
  withheld_balance: number;
  cash_advance_balance: number;
}): NonNullable<TransactionResult['newBalance']> {
  const available = Number(row.available_balance);
  const withheld = Number(row.withheld_balance);
  return {
    available,
    withheld,
    total: available + withheld,
    cashAdvance: Number(row.cash_advance_balance),
  };
}

const APPLY_BALANCE_DELTA = `
  mutation ApplyBalanceDelta(
    $where: accounts_bool_exp!
    $inc: accounts_inc_input!
  ) {
    update_accounts(
      where: $where
      _inc: $inc
      _set: { updated_at: "now()" }
    ) {
      returning {
        available_balance
        withheld_balance
        cash_advance_balance
      }
    }
  }
`;

const CLAIM_CASH_ADVANCE = `
  mutation ClaimCashAdvance(
    $accountId: uuid!
    $amount: numeric!
    $negAmount: numeric!
    $minBalance: numeric!
  ) {
    update_accounts(
      where: {
        id: { _eq: $accountId }
        cash_advance_balance: { _gte: $minBalance }
      }
      _inc: {
        available_balance: $amount
        cash_advance_balance: $negAmount
      }
    ) {
      returning {
        available_balance
        withheld_balance
        cash_advance_balance
      }
    }
  }
`;

const RELEASE_CASH_ADVANCE = `
  mutation ReleaseCashAdvanceClaim(
    $accountId: uuid!
    $amount: numeric!
    $posAmount: numeric!
  ) {
    update_accounts(
      where: { id: { _eq: $accountId } }
      _inc: {
        available_balance: $amount
        cash_advance_balance: $posAmount
      }
    ) { affected_rows }
  }
`;
