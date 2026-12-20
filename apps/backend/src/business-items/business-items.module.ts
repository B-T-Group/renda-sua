import { ItemRejectionsModule } from '../item-appeals/item-rejections.module';
import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BusinessContractsModule } from '../business-contracts/business-contracts.module';
import { BusinessItemsController } from './business-items.controller';
import { BusinessItemsService } from './business-items.service';
import { BusinessItemsAccessService } from './business-items-access.service';
import { BusinessLocationTransferService } from './business-location-transfer.service';
import { ItemDealsService } from '../item-deals/item-deals.service';
import { BusinessImagesModule } from '../business-images/business-images.module';
import { ImageThumbnailsModule } from '../image-thumbnails/image-thumbnails.module';
import { AiGenerationModule } from '../ai/ai-generation.module';
import { ItemsModule } from '../items/items.module';
import { ItemAiReviewModule } from '../item-ai-review/item-ai-review.module';
import { MerchantLifecycleModule } from '../merchant-lifecycle/merchant-lifecycle.module';
import { StripePaymentsModule } from '../stripe-payments/stripe-payments.module';
import { StripeTaxModule } from '../stripe-tax/stripe-tax.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CommissionConfigModule } from '../commissions/commission-config.module';
import { BusinessAccountTypeService } from './business-account-type.service';
import { FoodModule } from '../food/food.module';
import { CategoriesModule } from '../categories/categories.module';
import { CollectionsModule } from '../collections/collections.module';
import { MobilePaymentPhonesModule } from '../mobile-payment-phones/mobile-payment-phones.module';

@Module({
  imports: [
    ItemRejectionsModule,
    AuthModule,
    CommissionConfigModule,
    FoodModule,
    CategoriesModule,
    CollectionsModule,
    BusinessContractsModule,
    BusinessImagesModule,
    ImageThumbnailsModule,
    AiGenerationModule,
    ItemsModule,
    ItemAiReviewModule,
    StripePaymentsModule,
    StripeTaxModule,
    MerchantLifecycleModule,
    NotificationsModule,
    forwardRef(() => MobilePaymentPhonesModule),
  ],
  controllers: [BusinessItemsController],
  providers: [
    BusinessItemsService,
    BusinessItemsAccessService,
    BusinessLocationTransferService,
    ItemDealsService,
    BusinessAccountTypeService,
  ],
  exports: [
    BusinessItemsService,
    BusinessItemsAccessService,
    BusinessLocationTransferService,
    ItemDealsService,
    BusinessAccountTypeService,
  ],
})
export class BusinessItemsModule {}
