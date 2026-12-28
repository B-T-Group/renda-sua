import { Global, Module } from '@nestjs/common';
import { HasuraModule } from '../hasura/hasura.module';
import { MerchantAnalyticsService } from './merchant-analytics.service';
import { PostHogService } from './posthog.service';

@Global()
@Module({
  imports: [HasuraModule],
  providers: [PostHogService, MerchantAnalyticsService],
  exports: [PostHogService, MerchantAnalyticsService],
})
export class PostHogModule {}
