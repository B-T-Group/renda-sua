import { Module, forwardRef } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AdminAuthModule } from '../admin/admin-auth.module';
import { RbacModule } from '../rbac/rbac.module';
import { PromoteNudgeCronService } from './promote-nudge-cron.service';
import { PromoteNudgeService } from './promote-nudge.service';
import { BoostScopeService } from './boost-scope.service';
import { MetaMarketingModule } from '../meta-marketing/meta-marketing.module';
import { StripePaymentsModule } from '../stripe-payments/stripe-payments.module';
import { AdminBusinessBoostsController } from './admin-business-boosts.controller';
import { BoostAdPreviewService } from './boost-ad-preview.service';
import { BoostCatalogService } from './boost-catalog.service';
import { BoostInsightsService } from './boost-insights.service';
import { BoostLifecycleService } from './boost-lifecycle.service';
import { BoostMetaService } from './boost-meta.service';
import { BoostPaymentService } from './boost-payment.service';
import { BusinessBoostPaymentCallbackHandler } from './business-boost-payment-callback.handler';
import { BoostOpsService } from './boost-ops.service';
import { BusinessBoostsController } from './business-boosts.controller';
import { BusinessBoostsSettingsService } from './business-boosts-settings.service';
import { BusinessBoostsService } from './business-boosts.service';

/** Boost ads (paid Meta ads for a store). Backend only; see docs/platform-capabilities.md. */
@Module({
  imports: [forwardRef(() => NotificationsModule), StripePaymentsModule, MetaMarketingModule, AdminAuthModule, RbacModule],
  controllers: [BusinessBoostsController, AdminBusinessBoostsController],
  providers: [PromoteNudgeService, PromoteNudgeCronService, BoostScopeService, BoostAdPreviewService, BusinessBoostsService, BusinessBoostsSettingsService, BoostMetaService, BoostCatalogService, BoostOpsService, BoostInsightsService, BoostLifecycleService, BoostPaymentService, BusinessBoostPaymentCallbackHandler],
  exports: [BusinessBoostsService, BusinessBoostsSettingsService, BoostMetaService, BusinessBoostPaymentCallbackHandler],
})
export class BusinessBoostsModule {}
