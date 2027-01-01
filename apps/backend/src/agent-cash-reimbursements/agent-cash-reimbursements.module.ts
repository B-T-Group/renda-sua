import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin/admin-auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import {
  AdminAgentCashReimbursementsController,
  AgentCashReimbursementsController,
} from './agent-cash-reimbursements.controller';
import { AgentCashReimbursementsService } from './agent-cash-reimbursements.service';

@Module({
  imports: [AdminAuthModule, NotificationsModule],
  controllers: [
    AgentCashReimbursementsController,
    AdminAgentCashReimbursementsController,
  ],
  providers: [AgentCashReimbursementsService],
  exports: [AgentCashReimbursementsService],
})
export class AgentCashReimbursementsModule {}
