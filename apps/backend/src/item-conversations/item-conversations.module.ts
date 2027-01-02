import { Module } from '@nestjs/common';
import { HasuraModule } from '../hasura/hasura.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ItemConversationsCronService } from './item-conversations-cron.service';
import { ItemConversationsController } from './item-conversations.controller';
import { ItemConversationsService } from './item-conversations.service';
import { ItemPriceNegotiationsService } from './item-price-negotiations.service';

@Module({
  imports: [HasuraModule, NotificationsModule],
  controllers: [ItemConversationsController],
  providers: [
    ItemConversationsService,
    ItemPriceNegotiationsService,
    ItemConversationsCronService,
  ],
  exports: [ItemConversationsService, ItemPriceNegotiationsService],
})
export class ItemConversationsModule {}
