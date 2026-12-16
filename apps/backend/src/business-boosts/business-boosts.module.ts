import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin/admin-auth.module';
import { AiGenerationModule } from '../ai/ai-generation.module';
import { MetaMarketingModule } from '../meta-marketing/meta-marketing.module';
import { StripePaymentsModule } from '../stripe-payments/stripe-payments.module';
import { AdminBusinessBoostsController } from './admin-business-boosts.controller';
import { BoostAiService } from './boost-ai.service';
import { BoostInsightsService } from './boost-insights.service';
import { BoostMetaService } from './boost-meta.service';
import { BoostOpsService } from './boost-ops.service';
import { BusinessBoostsController } from './business-boosts.controller';
import { BusinessBoostsSettingsService } from './business-boosts-settings.service';
import { BusinessBoostsService } from './business-boosts.service';

/** Boost ads (paid Meta ads for a store). Backend only; see docs/platform-capabilities.md. */
@Module({
  imports: [StripePaymentsModule, MetaMarketingModule, AdminAuthModule, AiGenerationModule],
  controllers: [BusinessBoostsController, AdminBusinessBoostsController],
  providers: [BusinessBoostsService, BusinessBoostsSettingsService, BoostMetaService, BoostAiService, BoostOpsService, BoostInsightsService],
  exports: [BusinessBoostsService, BusinessBoostsSettingsService, BoostMetaService],
})
export class BusinessBoostsModule {}
