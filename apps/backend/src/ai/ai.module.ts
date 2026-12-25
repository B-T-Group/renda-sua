import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BusinessImagesModule } from '../business-images/business-images.module';
import { BusinessItemsModule } from '../business-items/business-items.module';
import { CategoriesModule } from '../categories/categories.module';
import { ItemAiReviewModule } from '../item-ai-review/item-ai-review.module';
import { AiController } from './ai.controller';
import { AiGenerationModule } from './ai-generation.module';

@Module({
  imports: [
    AuthModule,
    AiGenerationModule,
    BusinessImagesModule,
    BusinessItemsModule,
    CategoriesModule,
    ItemAiReviewModule,
  ],
  controllers: [AiController],
})
export class AiModule {}
