import { Injectable, Logger } from '@nestjs/common';
import type { PaymentCallbackHandler } from '../mobile-payments/payment-callback/payment-callback-handler.interface';
import type { MobilePaymentTransaction } from '../mobile-payments/mobile-payments-database.service';
import { BoostPaymentService } from './boost-payment.service';

/** MoMo and Stripe callbacks for payment_entity = 'business_boost' (entity_id = boost id). */
@Injectable()
export class BusinessBoostPaymentCallbackHandler implements PaymentCallbackHandler {
  private readonly logger = new Logger(BusinessBoostPaymentCallbackHandler.name);

  constructor(private readonly payments: BoostPaymentService) {}

  supportsPaymentEntity(paymentEntity: string | undefined): boolean {
    return paymentEntity === 'business_boost';
  }

  async finalizeCashReconciliationAfterPayment(_transaction: MobilePaymentTransaction): Promise<void> {
    return;
  }

  async onPaymentSuccess(transaction: MobilePaymentTransaction): Promise<void> {
    await this.payments.processPaymentSuccess(transaction);
  }

  async onPaymentFailure(transaction: MobilePaymentTransaction, message: string): Promise<void> {
    this.logger.log(`Boost payment FAILED for ${transaction.entity_id || transaction.reference}: ${message}`);
    await this.payments.processPaymentFailure(transaction, message);
  }
}
