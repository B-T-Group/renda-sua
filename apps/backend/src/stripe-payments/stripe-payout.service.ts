import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { roundToMinor } from '../commissions/money-rounding';
import { StripeConnectService } from './stripe-connect.service';
import { StripePaymentsDatabaseService } from './stripe-payments-database.service';
import { StripeService } from './stripe.service';

export interface StripePayoutParams {
  amount: number;
  currency: string;
  accountId: string;
  userId: string;
  description: string;
  withdrawalMemoPrefix?: string;
}

export interface StripePayoutResult {
  success: boolean;
  error?: string;
  data?: {
    transactionId: string;
    transferId?: string;
    message?: string;
  };
}

type StripeErrorDetails = { code: string; type: string; message: string };

function transferFailedBody(details: StripeErrorDetails): Record<string, unknown> {
  return {
    success: false,
    message: 'Failed to process Stripe payout',
    error: 'TRANSFER_FAILED',
    stripe_code: details.code,
    stripe_message: details.message,
  };
}

function stripeErrorDetails(error: unknown): StripeErrorDetails {
  const err = error as {
    code?: string;
    type?: string;
    message?: string;
    raw?: { code?: string; type?: string; message?: string };
  };
  return {
    code: String(err?.code || err?.raw?.code || 'unknown'),
    type: String(err?.type || err?.raw?.type || 'unknown'),
    message: String(err?.raw?.message || err?.message || error),
  };
}

@Injectable()
export class StripePayoutService {
  private readonly logger = new Logger(StripePayoutService.name);

  constructor(
    private readonly databaseService: StripePaymentsDatabaseService,
    private readonly accountsService: AccountsService,
    private readonly stripeService: StripeService,
    private readonly connectService: StripeConnectService
  ) {}

  private generateReference(): string {
    const timestamp = Date.now().toString().slice(-8);
    const random = Math.random().toString(36).slice(2, 6);
    return `SP${timestamp}${random}`;
  }

  /**
   * Wire funds from the internal wallet to the user's Connect account via a
   * Stripe Transfer, then record the matching withdrawal ledger debit.
   */
  async executePayout(
    params: StripePayoutParams,
    options: { throwOnFailure: boolean }
  ): Promise<StripePayoutResult> {
    // Stripe moves whole minor units and the ledger stores 2 decimals: debit
    // exactly what is transferred.
    params = { ...params, amount: roundToMinor(params.amount, params.currency) };
    const precheck = await this.runPrechecks(params);
    if (precheck) return this.handleFailure(precheck, options);

    const connect = await this.connectService.getByUserId(params.userId);
    if (!connect) {
      return this.handleFailure(
        {
          status: HttpStatus.BAD_REQUEST,
          body: {
            success: false,
            message: 'Stripe Connect account not found',
            error: 'NO_CONNECT_ACCOUNT',
          },
        },
        options
      );
    }

    const reference = this.generateReference();
    const tx = await this.databaseService.createTransaction({
      reference,
      amount: params.amount,
      currency: params.currency,
      description: params.description,
      account_id: params.accountId,
      transaction_type: 'GIVE_CHANGE',
    });

    return this.transferAndDebit(
      tx.id,
      reference,
      params,
      connect.stripe_account_id,
      options
    );
  }

  private async runPrechecks(
    params: StripePayoutParams
  ): Promise<{ status: HttpStatus; body: Record<string, unknown> } | null> {
    const ownsAccount = await this.accountsService.accountBelongsToUser(
      params.accountId,
      params.userId
    );
    if (!ownsAccount) {
      return {
        status: HttpStatus.FORBIDDEN,
        body: { success: false, error: 'ACCOUNT_NOT_OWNED' },
      };
    }

    const balance = await this.accountsService.getAccountBalance(
      params.accountId
    );
    if (!balance) {
      return {
        status: HttpStatus.BAD_REQUEST,
        body: { success: false, error: 'ACCOUNT_NOT_FOUND' },
      };
    }
    if (balance.availableBalance < params.amount) {
      return {
        status: HttpStatus.BAD_REQUEST,
        body: {
          success: false,
          message: 'Insufficient funds',
          error: 'INSUFFICIENT_FUNDS',
        },
      };
    }
    const ready = await this.connectService.isPayoutReady(params.userId);
    if (!ready) {
      return {
        status: HttpStatus.BAD_REQUEST,
        body: {
          success: false,
          message: 'Stripe Connect account is not payout-ready',
          error: 'CONNECT_NOT_READY',
        },
      };
    }
    return null;
  }

  private async transferAndDebit(
    txId: string,
    reference: string,
    params: StripePayoutParams,
    destinationAccountId: string,
    options: { throwOnFailure: boolean }
  ): Promise<StripePayoutResult> {
    let transferId: string | undefined;
    try {
      const transfer = await this.stripeService.createTransfer({
        amount: params.amount,
        currency: params.currency,
        destinationAccountId,
        reference,
        description: params.description,
      });
      transferId = transfer.id;
    } catch (error: unknown) {
      return this.recordTransferFailure(
        txId,
        params,
        destinationAccountId,
        error,
        options
      );
    }

    const memoPrefix = params.withdrawalMemoPrefix || 'Stripe payout';
    const withdrawal = await this.accountsService.registerWithdrawalIfNotExists(
      {
        accountId: params.accountId,
        amount: params.amount,
        memo: `${memoPrefix} - ${reference}`,
        referenceId: txId,
      }
    );
    if (!withdrawal.success) {
      const reversalFailure = await this.reverseTransferAfterWithdrawalFailure(
        transferId,
        txId,
        withdrawal.error
      );
      const errorMessage = reversalFailure
        ? `Withdrawal ledger debit failed: ${withdrawal.error}; Stripe transfer reversal also failed: ${reversalFailure}`
        : `Withdrawal ledger debit failed: ${withdrawal.error}`;
      await this.databaseService.updateTransaction(txId, {
        status: 'failed',
        stripe_payment_intent_id: transferId,
        error_message: errorMessage,
        error_code: reversalFailure
          ? 'WITHDRAWAL_AND_REVERSAL_FAILED'
          : 'WITHDRAWAL_FAILED',
      });
      return this.handleFailure(
        {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          body: {
            success: false,
            error: reversalFailure
              ? 'WITHDRAWAL_AND_REVERSAL_FAILED'
              : 'WITHDRAWAL_FAILED',
          },
        },
        options
      );
    }

    try {
      await this.databaseService.updateTransaction(txId, {
        status: 'success',
        stripe_payment_intent_id: transferId,
      });
    } catch (error: any) {
      this.logger.error(
        `Stripe payout ${txId} succeeded (transfer ${transferId}) but status update failed: ${error?.message || error}`
      );
    }

    return {
      success: true,
      data: { transactionId: txId, transferId },
    };
  }

  private async recordTransferFailure(
    txId: string,
    params: StripePayoutParams,
    destinationAccountId: string,
    error: unknown,
    options: { throwOnFailure: boolean }
  ): Promise<StripePayoutResult> {
    const details = stripeErrorDetails(error);
    this.logTransferFailure(txId, params, destinationAccountId, details);
    await this.databaseService.updateTransaction(txId, {
      status: 'failed',
      error_message: `[${details.code}] ${details.message}`,
      error_code: 'TRANSFER_FAILED',
    });
    return this.handleFailure(
      {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        body: transferFailedBody(details),
      },
      options
    );
  }

  private logTransferFailure(
    txId: string,
    params: StripePayoutParams,
    destinationAccountId: string,
    details: StripeErrorDetails
  ): void {
    this.logger.error(
      `stripe_transfer_failed tx=${txId} user=${params.userId} dest=${destinationAccountId} amount=${params.amount} ${params.currency} desc=${params.description} stripe_code=${details.code} stripe_type=${details.type} message=${details.message}`
    );
  }

  private async reverseTransferAfterWithdrawalFailure(
    transferId: string,
    txId: string,
    withdrawalError?: string
  ): Promise<string | null> {
    try {
      await this.stripeService.createTransferReversal(
        transferId,
        `reversal_payout_${txId}`
      );
      this.logger.warn(
        `Reversed Stripe transfer ${transferId} after ledger debit failed for payout ${txId}`
      );
      return null;
    } catch (error: any) {
      const message = String(error?.message || error);
      this.logger.error(
        `Failed to reverse Stripe transfer ${transferId} after withdrawal failure (${withdrawalError}): ${message}`
      );
      return message;
    }
  }

  private handleFailure(
    err: { status: HttpStatus; body: Record<string, unknown> },
    options: { throwOnFailure: boolean }
  ): StripePayoutResult {
    if (options.throwOnFailure) {
      throw new HttpException(err.body, err.status);
    }
    const error = String(err.body.error ?? 'PAYOUT_FAILED');
    this.logger.warn(`Stripe payout failed: ${JSON.stringify(err.body)}`);
    return { success: false, error };
  }
}
