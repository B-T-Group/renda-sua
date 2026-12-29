import { Module, forwardRef } from '@nestjs/common';
import { AdminAuthModule } from '../admin/admin-auth.module';
import { MobilePaymentsPayoutModule } from '../mobile-payments/mobile-payments-payout.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReferralBountyAdminController, ReferralBountyController } from './referral-bounty.controller';
import { ReferralBountyEngine } from './referral-bounty.engine';
import { ReferralBountyNotifier } from './referral-bounty.notifier';
import { ReferralBountyService } from './referral-bounty.service';

@Module({
  imports: [AdminAuthModule, MobilePaymentsPayoutModule, forwardRef(() => NotificationsModule)],
  controllers: [ReferralBountyAdminController, ReferralBountyController],
  providers: [ReferralBountyService, ReferralBountyEngine, ReferralBountyNotifier],
})
export class ReferralBountiesModule {}
