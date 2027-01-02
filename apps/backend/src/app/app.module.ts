import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { SentryModule } from '@sentry/nestjs/setup';
import { WinstonModule } from 'nest-winston';
import { ClsModule } from 'nestjs-cls';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { LoggingInterceptor } from '../common/interceptors/logging.interceptor';
import { UserThrottlerGuard } from '../common/guards/user-throttler.guard';
import { AccountsController } from '../accounts/accounts.controller';
import { AccountsModule } from '../accounts/accounts.module';
import { WithdrawalRequestsModule } from '../withdrawal-requests/withdrawal-requests.module';
import { AgentCashReimbursementsModule } from '../agent-cash-reimbursements/agent-cash-reimbursements.module';
import { AddressesModule } from '../addresses/addresses.module';
import { AdminModule } from '../admin/admin.module';
import { AgentsModule } from '../agents/agents.module';
import { AiModule } from '../ai/ai.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AssistantModule } from '../assistant/assistant.module';
import { AuthModule } from '../auth/auth.module';
import { setupRequestContextCls } from '../auth/request-context-cls.setup';
import { AwsModule } from '../aws/aws.module';
import { BusinessTokensModule } from '../business-tokens/business-tokens.module';
import { ReelAiTokensModule } from '../reel-ai-tokens/reel-ai-tokens.module';
import { BusinessBoostsModule } from '../business-boosts/business-boosts.module';
import { BrandsModule } from '../brands/brands.module';
import { BusinessAgentsModule } from '../business-agents/business-agents.module';
import { BusinessItemsModule } from '../business-items/business-items.module';
import { UrlImportModule } from '../url-import/url-import.module';
import { BusinessImagesModule } from '../business-images/business-images.module';
import { BusinessVerificationModule } from '../business-verification/business-verification.module';
import { AgentContractsModule } from '../agent-contracts/agent-contracts.module';
import { BusinessContractsModule } from '../business-contracts/business-contracts.module';
import { CategoriesModule } from '../categories/categories.module';
import { ClientsModule } from '../clients/clients.module';
import { BlogModule } from '../blog/blog.module';
import { CollectionsModule } from '../collections/collections.module';
import { CommerceIntegrationsModule } from '../commerce-integrations/commerce-integrations.module';
import configuration from '../config/configuration';
import { DatabaseModule } from '../database/database.module';
import { DeliveryPinModule } from '../delivery-pin/delivery-pin.module';
import { EmbeddingsModule } from '../embeddings/embeddings.module';
import { FacebookCatalogFeedModule } from '../facebook-catalog-feed/facebook-catalog-feed.module';
import { createWinstonConfig } from '../config/logging.config';
import { DashboardModule } from '../dashboard/dashboard.module';
import { MerchantEngagementModule } from '../merchant-engagement/merchant-engagement.module';
import { DeliveryModule } from '../delivery/delivery.module';
import { GoogleModule } from '../google/google.module';
import { ImageValidationModule } from '../image-validation/image-validation.module';
import { HasuraModule } from '../hasura/hasura.module';
import { InventoryItemsModule } from '../inventory-items/inventory-items.module';
import { LocationsModule } from '../locations/locations.module';
import { MessagesModule } from '../messages/messages.module';
import { MobilePaymentsModule } from '../mobile-payments/mobile-payments.module';
import { MobilePaymentsCoreModule } from '../mobile-payments/mobile-payments-core.module';
import { DiasporaModule } from '../diaspora/diaspora.module';
import { StripePaymentsModule } from '../stripe-payments/stripe-payments.module';
import { StripeTaxModule } from '../stripe-tax/stripe-tax.module';
import { MtnMomoController } from '../mtn-momo/mtn-momo.controller';
import { MtnMomoModule } from '../mtn-momo/mtn-momo.module';
import { OrangeMomoController } from '../orange-momo/orange-momo.controller';
import { OrangeMomoModule } from '../orange-momo/orange-momo.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OrdersModule } from '../orders/orders.module';
import { RatingsModule } from '../ratings/ratings.module';
import { RecipientsModule } from '../recipients/recipients.module';
import { RentalItemImagesModule } from '../rental-item-images/rental-item-images.module';
import { RentalListingAiReviewModule } from '../rental-listing-ai-review/rental-listing-ai-review.module';
import { ItemAiReviewModule } from '../item-ai-review/item-ai-review.module';
import { IdDocumentAiReviewModule } from '../id-document-ai-review/id-document-ai-review.module';
import { AiImageCleanupModule } from '../ai-image-cleanup/ai-image-cleanup.module';
import { ImageThumbnailsModule } from '../image-thumbnails/image-thumbnails.module';
import { RentalsModule } from '../rentals/rentals.module';
import { ItemVariantsModule } from '../item-variants/item-variants.module';
import { ItemViewsModule } from '../item-views/item-views.module';
import { ItemLikesModule } from '../item-likes/item-likes.module';
import { RestockAlertsModule } from '../restock-alerts/restock-alerts.module';
import { DedicatedAgentsModule } from '../dedicated-agents/dedicated-agents.module';
import { BusinessFollowsModule } from '../business-follows/business-follows.module';
import { ProductInterestModule } from '../product-interest/product-interest.module';
import { ExportOrdersModule } from '../export-orders/export-orders.module';
import { MarketplacePublicModule } from '../marketplace-public/marketplace-public.module';
import { MetaConversionsModule } from '../meta-conversions/meta-conversions.module';
import { SiteEventsModule } from '../site-events/site-events.module';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { ServicesModule } from '../services/services.module';
import { SmsModule } from '../sms/sms.module';
import { SubcategoriesModule } from '../subcategories/subcategories.module';
import { SupportModule } from '../support/support.module';
import { TwilioVerifyModule } from '../twilio-verify/twilio-verify.module';
import { UploadsModule } from '../uploads/uploads.module';
import { UsersModule } from '../users/users.module';
import { ThreadsModule } from '../threads/threads.module';
import { ItemConversationsModule } from '../item-conversations/item-conversations.module';
import { BusinessReferralPayoutsModule } from '../business-referral-payouts/business-referral-payouts.module';
import { PaymentProgramsModule } from '../payment-programs/payment-programs.module';
import { ReferralBountiesModule } from '../referral-bounties/referral-bounties.module';
import { RepresentativeCompensationModule } from '../representative-compensation/representative-compensation.module';
import { RepresentativeCommissionModule } from '../representative-commission/representative-commission.module';
import { CreditsModule } from '../credits/credits.module';
import { AccountRechargeModule } from '../admin/account-recharge/account-recharge.module';
import { MobilePaymentPhonesModule } from '../mobile-payment-phones/mobile-payment-phones.module';
import { LaunchPromoModule } from '../launch-promo/launch-promo.module';
import { BusinessesModule } from '../businesses/businesses.module';
import { DelegationsModule } from '../delegations/delegations.module';
import { LocationTablesModule } from '../location-tables/location-tables.module';
import { LocationAvailabilityModule } from '../location-availability/location-availability.module';
import { RestaurantsModule } from '../restaurants/restaurants.module';
import { MerchantPresenceModule } from '../merchant-presence/merchant-presence.module';
import { CatalogArtworkModule } from '../catalog-artwork/catalog-artwork.module';
import { CatalogExperienceModule } from '../catalog-experience/catalog-experience.module';
import { CatalogStopsModule } from '../catalog-stops/catalog-stops.module';
import { CatalogCacheModule } from '../catalog-cache/catalog-cache.module';
import { AppConfigModule } from '../app-config/app-config.module';
import { ContentReportsModule } from '../content-reports/content-reports.module';
import { ReelAiReviewModule } from '../reel-ai-review/reel-ai-review.module';
import { ReelMediaModule } from '../reel-media/reel-media.module';
import { ReelsModule } from '../reels/reels.module';
import { ReelCommentsModule } from '../reel-comments/reel-comments.module';
import { ReelBoostsModule } from '../reel-boosts/reel-boosts.module';
import { ReelAiGenerateModule } from '../reel-ai-generate/reel-ai-generate.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    SentryModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      cache: true,
      expandVariables: true,
      envFilePath: [`.env.${process.env.NODE_ENV || 'development'}`, '.env'],
    }),
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        setup: (cls, req) => {
          setupRequestContextCls(cls, req);
        },
      },
    }),
    ScheduleModule.forRoot(),
    EventEmitterModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        name: 'short',
        ttl: 60000,
        limit: parseInt(process.env.THROTTLE_SHORT_LIMIT || '100', 10),
      },
    ]),
    WinstonModule.forRootAsync({
      useFactory: () => {
        return createWinstonConfig({
          logGroupName:
            process.env.CLOUDWATCH_LOG_GROUP || 'rendasua-backend-logs',
          logStreamName:
            process.env.CLOUDWATCH_LOG_STREAM ||
            `${process.env.DEPLOYMENT_ENV || 'app'}-${new Date().toISOString().split('T')[0]}`,
          region: process.env.AWS_REGION || 'ca-central-1',
          accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
          logLevel: process.env.LOG_LEVEL || 'debug',
          enableCloudWatch: process.env.ENABLE_CLOUDWATCH === 'true',
          enableConsole: true,
        });
      },
    }),
    DatabaseModule,
    DeliveryPinModule,
    HasuraModule,
    CatalogCacheModule,
    AppConfigModule,
    ContentReportsModule,
    ReelsModule,
    ReelCommentsModule,
    ReelBoostsModule,
    ReelAiGenerateModule,
    ReelMediaModule,
    ReelAiReviewModule,
    AccountsModule,
    WithdrawalRequestsModule,
    AgentCashReimbursementsModule,
    AddressesModule,
    GoogleModule,
    EmbeddingsModule,
    SmsModule,
    InventoryItemsModule,
    MobilePaymentsCoreModule,
    AuthModule,
    AnalyticsModule,
    BlogModule,
    CollectionsModule,
    LocationsModule,
    MessagesModule,
    ServicesModule,
    UploadsModule,
    UsersModule,
    OrdersModule,
    RatingsModule,
    RecipientsModule,
    RentalsModule,
    RentalListingAiReviewModule,
    ItemAiReviewModule,
    IdDocumentAiReviewModule,
    AiImageCleanupModule,
    ImageThumbnailsModule,
    RentalItemImagesModule,
    ItemVariantsModule,
    ItemViewsModule,
    ItemLikesModule,
    RestockAlertsModule,
    DedicatedAgentsModule,
    BusinessFollowsModule,
    ProductInterestModule,
    ExportOrdersModule,
    MetaConversionsModule,
    MarketplacePublicModule,
    FacebookCatalogFeedModule,
    WhatsAppModule,
    SiteEventsModule,
    AgentsModule,
    ClientsModule,
    AwsModule,
    MtnMomoModule,
    OrangeMomoModule,
    MobilePaymentsModule,
    StripePaymentsModule,
    StripeTaxModule,
    DiasporaModule,
    AdminModule,
    NotificationsModule,
    BrandsModule,
    BusinessAgentsModule,
    BusinessItemsModule,
    UrlImportModule,
    BusinessImagesModule,
    BusinessTokensModule,
    ReelAiTokensModule,
    BusinessBoostsModule,
    CommerceIntegrationsModule,
    ImageValidationModule,
    BusinessVerificationModule,
    BusinessContractsModule,
    AgentContractsModule,
    CategoriesModule,
    SubcategoriesModule,
    AiModule,
    AssistantModule,
    DashboardModule,
    MerchantEngagementModule,
    DeliveryModule,
    SupportModule,
    TwilioVerifyModule,
    ThreadsModule,
    ItemConversationsModule,
    BusinessReferralPayoutsModule,
    PaymentProgramsModule,
    ReferralBountiesModule,
    RepresentativeCompensationModule,
    RepresentativeCommissionModule,
    CreditsModule,
    LaunchPromoModule,
    BusinessesModule,
    DelegationsModule,
    LocationTablesModule,
    LocationAvailabilityModule,
    RestaurantsModule,
    MerchantPresenceModule,
    CatalogArtworkModule,
    CatalogExperienceModule,
    CatalogStopsModule,
    AccountRechargeModule,
    MobilePaymentPhonesModule,
  ],
  controllers: [
    AppController,
    AccountsController,
    MtnMomoController,
    OrangeMomoController,
  ],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: UserThrottlerGuard,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
  ],
})
export class AppModule {}
