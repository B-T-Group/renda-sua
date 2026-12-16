import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { HasuraModule } from '../hasura/hasura.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { StripePaymentsModule } from '../stripe-payments/stripe-payments.module';
import { StripeAutoPayoutService } from './stripe-auto-payout.service';

/** Stripe auto-payout sweep, hourly retry and Connect-ready trigger. Must not inject request-scoped providers (cron). */
@Module({
  imports: [AccountsModule, HasuraModule, NotificationsModule, StripePaymentsModule],
  providers: [StripeAutoPayoutService],
  exports: [StripeAutoPayoutService],
})
export class StripeAutoPayoutModule {}
