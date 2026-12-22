import { Injectable, Logger } from '@nestjs/common';
import type { PaymentCallbackHandler } from '../mobile-payments/payment-callback/payment-callback-handler.interface';
import type { MobilePaymentTransaction } from '../mobile-payments/mobile-payments-database.service';
import { SUPERSEDED_BY_RETRY } from '../orders/pay-after-retry.util';
import { RentalsService } from './rentals.service';

@Injectable()
export class RentalPaymentCallbackHandler implements PaymentCallbackHandler {
  private readonly logger = new Logger(RentalPaymentCallbackHandler.name);

  constructor(private readonly rentalsService: RentalsService) {}

  supportsPaymentEntity(paymentEntity: string | undefined): boolean {
    return paymentEntity === 'rental_booking';
  }

  async finalizeCashReconciliationAfterPayment(
    _transaction: MobilePaymentTransaction
  ): Promise<void> {
    return;
  }

  async onPaymentSuccess(transaction: MobilePaymentTransaction): Promise<void> {
    await this.rentalsService.processRentalBookingPayment(transaction);
  }

  /** Credit is already in the wallet. Retry applies the booking; decline refunds. */
  async onLateSuccessAfterSupersede(
    transaction: MobilePaymentTransaction
  ): Promise<'applied' | 'duplicate'> {
    if (String(transaction.error_code || '') === SUPERSEDED_BY_RETRY) {
      await this.rentalsService.processRentalBookingPayment(transaction);
      return 'applied';
    }
    const queued = await this.rentalsService.recoverDeclinedLateCollect(transaction);
    return queued ? 'applied' : 'duplicate';
  }

  /** Stripe manual-capture authorization (contract + deposit held on card). */
  async onPaymentAuthorized(
    transaction: MobilePaymentTransaction
  ): Promise<void> {
    await this.rentalsService.processRentalBookingAuthorization(transaction);
  }

  async onPaymentFailure(
    transaction: MobilePaymentTransaction,
    _message: string
  ): Promise<void> {
    const bookingNumber =
      transaction.entity_id || transaction.reference || 'unknown';
    this.logger.log(
      `Rental booking payment callback FAILED for booking ${bookingNumber} (will keep booking retryable).`
    );
  }
}
