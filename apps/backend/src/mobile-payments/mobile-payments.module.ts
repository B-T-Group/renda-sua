import { LocationsModule } from '../locations/locations.module';
import { PhoneRequiredService } from '../users/phone-required.service';
import { Module, forwardRef } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { AuthModule } from '../auth/auth.module';
import { AdminMobilePaymentsController } from './admin-mobile-payments.controller';
import { GiveChangePayoutService } from './give-change-payout.service';
import { MobilePaymentCallbackProcessor } from './mobile-payment-callback.processor';
import { MobilePaymentsCoreModule } from './mobile-payments-core.module';
import { PaymentMethodFeesModule } from '../payment-method-fees/payment-method-fees.module';
import { MobilePaymentsController } from './mobile-payments.controller';
import { MobileTransactionAccessService } from './mobile-transaction-access.service';
import { PaymentCallbackRegistryService } from './payment-callback/payment-callback-registry.service';
import { PendingWithdrawalReconcilerService } from './pending-withdrawal-reconciler.service';
import { PendingWithdrawalResolveService } from './pending-withdrawal-resolve.service';

@Module({
  imports: [
    LocationsModule,
    MobilePaymentsCoreModule,
    PaymentMethodFeesModule,
    forwardRef(() => AdminModule),
    AuthModule,
  ],
  controllers: [MobilePaymentsController, AdminMobilePaymentsController],
  providers: [
    MobilePaymentCallbackProcessor,
    PhoneRequiredService,
    PaymentCallbackRegistryService,
    GiveChangePayoutService,
    PendingWithdrawalResolveService,
    PendingWithdrawalReconcilerService,
    MobileTransactionAccessService,
    {
      provide: 'MobilePaymentCallbackProcessor',
      useExisting: MobilePaymentCallbackProcessor,
    },
  ],
  exports: [GiveChangePayoutService, PendingWithdrawalResolveService],
})
export class MobilePaymentsModule {}
