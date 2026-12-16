import { Module } from '@nestjs/common';
import { StripePaymentsModule } from '../stripe-payments/stripe-payments.module';
import { BusinessBoostsController } from './business-boosts.controller';
import { BusinessBoostsSettingsService } from './business-boosts-settings.service';
import { BusinessBoostsService } from './business-boosts.service';

/** Boost ads (paid Meta ads for a store). Backend only; see docs/platform-capabilities.md. */
@Module({
  imports: [StripePaymentsModule],
  controllers: [BusinessBoostsController],
  providers: [BusinessBoostsService, BusinessBoostsSettingsService],
  exports: [BusinessBoostsService, BusinessBoostsSettingsService],
})
export class BusinessBoostsModule {}
