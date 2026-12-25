import { Module } from '@nestjs/common';
import { AiGenerationModule } from '../ai/ai-generation.module';
import { AuthModule } from '../auth/auth.module';
import { HasuraModule } from '../hasura/hasura.module';
import { ImageValidationModule } from '../image-validation/image-validation.module';
import { MerchantLifecycleModule } from '../merchant-lifecycle/merchant-lifecycle.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RepresentativeCompensationModule } from '../representative-compensation/representative-compensation.module';
import { CollectionsModule } from '../collections/collections.module';
import { ItemRejectionsModule } from '../item-appeals/item-rejections.module';
import { ItemAiProposalController } from './item-ai-proposal.controller';
import { ItemAiProposalService } from './item-ai-proposal.service';
import { ItemAiReviewAdminService } from './item-ai-review-admin.service';
import { ItemAiReviewInternalController } from './item-ai-review-internal.controller';
import { ItemAiReviewModelService } from './item-ai-review-model.service';
import { ItemAiReviewQueueService } from './item-ai-review-queue.service';
import { ItemAiListingAttestationService } from './item-ai-listing-attestation.service';
import { ItemAiReviewService } from './item-ai-review.service';
import { ItemAiReviewSweeperService } from './item-ai-review-sweeper.service';

@Module({
  imports: [
    AuthModule,
    HasuraModule,
    NotificationsModule,
    ImageValidationModule,
    MerchantLifecycleModule,
    AiGenerationModule,
    RepresentativeCompensationModule,
    CollectionsModule,
    ItemRejectionsModule,
  ],
  controllers: [ItemAiReviewInternalController, ItemAiProposalController],
  providers: [
    ItemAiReviewQueueService,
    ItemAiReviewModelService,
    ItemAiListingAttestationService,
    ItemAiReviewService,
    ItemAiProposalService,
    ItemAiReviewAdminService,
    ItemAiReviewSweeperService,
  ],
  exports: [
    ItemAiListingAttestationService,
    ItemAiReviewService,
    ItemAiReviewAdminService,
    ItemAiProposalService,
  ],
})
export class ItemAiReviewModule {}
