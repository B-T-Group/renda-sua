import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin/admin-auth.module';
import { WithdrawalPinService } from '../admin/withdrawal-pin.service';
import { NotificationsModule } from '../notifications/notifications.module';
import {
  AdminWithdrawalRequestsController,
  WithdrawalRequestsController,
} from './withdrawal-requests.controller';
import { WithdrawalRequestsService } from './withdrawal-requests.service';

@Module({
  imports: [AdminAuthModule, NotificationsModule],
  controllers: [
    WithdrawalRequestsController,
    AdminWithdrawalRequestsController,
  ],
  providers: [WithdrawalRequestsService, WithdrawalPinService],
})
export class WithdrawalRequestsModule {}
