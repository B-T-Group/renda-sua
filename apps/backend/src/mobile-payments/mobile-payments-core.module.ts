import { Global, Module } from '@nestjs/common';
import { HasuraModule } from '../hasura/hasura.module';
import { MtnMomoModule } from '../mtn-momo/mtn-momo.module';
import { OrangeMomoModule } from '../orange-momo/orange-momo.module';
import { MobilePaymentsDatabaseService } from './mobile-payments-database.service';
import { PhoneAutoVerificationService } from '../users/phone-auto-verification.service';
import { MobilePaymentsService } from './mobile-payments.service';
import { FedaPayService } from './providers/fedapay.service';
import { FreemopayService } from './providers/freemopay.service';
import { MyPVitService } from './providers/mypvit.service';

@Global()
@Module({
  imports: [HasuraModule, MtnMomoModule, OrangeMomoModule],
  providers: [
    MobilePaymentsService,
    MobilePaymentsDatabaseService,
    PhoneAutoVerificationService,
    MyPVitService,
    FreemopayService,
    FedaPayService,
  ],
  exports: [
    MobilePaymentsService,
    MobilePaymentsDatabaseService,
    MyPVitService,
    FreemopayService,
    FedaPayService,
  ],
})
export class MobilePaymentsCoreModule {}
