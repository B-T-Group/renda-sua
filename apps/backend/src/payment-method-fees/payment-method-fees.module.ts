import { Module } from '@nestjs/common';
import { PaymentMethodFeeConfigService } from './payment-method-fee-config.service';

@Module({
  providers: [PaymentMethodFeeConfigService],
  exports: [PaymentMethodFeeConfigService],
})
export class PaymentMethodFeesModule {}
