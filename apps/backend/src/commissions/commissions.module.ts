import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { HasuraModule } from '../hasura/hasura.module';
import { LaunchPromoModule } from '../launch-promo/launch-promo.module';
import { MobilePaymentsPayoutModule } from '../mobile-payments/mobile-payments-payout.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { StripePaymentsModule } from '../stripe-payments/stripe-payments.module';
import { RepresentativeCommissionModule } from '../representative-commission/representative-commission.module';
import { StripeAutoPayoutModule } from '../stripe-auto-payout/stripe-auto-payout.module';
import { CommissionConfigModule } from './commission-config.module';
import { CommissionsService } from './commissions.service';

@Module({
  imports: [
    AccountsModule,
    CommissionConfigModule,
    HasuraModule,
    LaunchPromoModule,
    MobilePaymentsPayoutModule,
    NotificationsModule,
    StripePaymentsModule,
    RepresentativeCommissionModule,
    StripeAutoPayoutModule,
  ],
  providers: [CommissionsService],
  exports: [CommissionConfigModule, CommissionsService],
})
export class CommissionsModule {}
