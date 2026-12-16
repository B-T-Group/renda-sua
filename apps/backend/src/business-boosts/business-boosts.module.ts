import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin/admin-auth.module';
import { MetaMarketingModule } from '../meta-marketing/meta-marketing.module';
import { StripePaymentsModule } from '../stripe-payments/stripe-payments.module';
import { AdminBusinessBoostsController } from './admin-business-boosts.controller';
import { BoostMetaService } from './boost-meta.service';
import { BusinessBoostsController } from './business-boosts.controller';
import { BusinessBoostsSettingsService } from './business-boosts-settings.service';
import { BusinessBoostsService } from './business-boosts.service';

/** Boost ads (paid Meta ads for a store). Backend only; see docs/platform-capabilities.md. */
@Module({
  imports: [StripePaymentsModule, MetaMarketingModule, AdminAuthModule],
  controllers: [BusinessBoostsController, AdminBusinessBoostsController],
  providers: [BusinessBoostsService, BusinessBoostsSettingsService, BoostMetaService],
  exports: [BusinessBoostsService, BusinessBoostsSettingsService, BoostMetaService],
})
export class BusinessBoostsModule {}
