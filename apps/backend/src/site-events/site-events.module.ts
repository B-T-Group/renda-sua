import { Module } from '@nestjs/common';
import { HasuraModule } from '../hasura/hasura.module';
import { PostHogModule } from '../posthog/posthog.module';
import { SiteEventsController } from './site-events.controller';
import { SiteEventsService } from './site-events.service';

@Module({
  imports: [HasuraModule, PostHogModule],
  controllers: [SiteEventsController],
  providers: [SiteEventsService],
  exports: [SiteEventsService],
})
export class SiteEventsModule {}
