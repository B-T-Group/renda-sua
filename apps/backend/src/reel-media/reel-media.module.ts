import { Module } from '@nestjs/common';
import { HasuraModule } from '../hasura/hasura.module';
import { MuxModule } from '../mux/mux.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReelAiReviewModule } from '../reel-ai-review/reel-ai-review.module';
import { ReelsModule } from '../reels/reels.module';
import { MuxWebhookController } from './mux-webhook.controller';
import { MuxWebhookService } from './mux-webhook.service';
import { ReelMediaController } from './reel-media.controller';
import { ReelMediaService } from './reel-media.service';
import { ReelProcessingSweeperService } from './reel-processing-sweeper.service';

@Module({
  imports: [
    HasuraModule,
    MuxModule,
    ReelsModule,
    ReelAiReviewModule,
    NotificationsModule,
  ],
  controllers: [ReelMediaController, MuxWebhookController],
  providers: [
    ReelMediaService,
    MuxWebhookService,
    ReelProcessingSweeperService,
  ],
})
export class ReelMediaModule {}
