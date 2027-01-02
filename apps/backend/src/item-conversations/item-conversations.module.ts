import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { HasuraModule } from '../hasura/hasura.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ItemConversationsController } from './item-conversations.controller';
import { ItemConversationsCronService } from './item-conversations-cron.service';
import { ItemConversationsService } from './item-conversations.service';

@Module({
  imports: [AuthModule, HasuraModule, NotificationsModule],
  controllers: [ItemConversationsController],
  providers: [ItemConversationsService, ItemConversationsCronService],
  exports: [ItemConversationsService],
})
export class ItemConversationsModule {}
