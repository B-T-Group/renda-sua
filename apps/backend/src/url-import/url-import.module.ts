import { Module } from '@nestjs/common';
import { AiGenerationModule } from '../ai/ai-generation.module';
import { AuthModule } from '../auth/auth.module';
import { AwsModule } from '../aws/aws.module';
import { BusinessImagesModule } from '../business-images/business-images.module';
import { BusinessItemsModule } from '../business-items/business-items.module';
import { CategoriesModule } from '../categories/categories.module';
import { HasuraModule } from '../hasura/hasura.module';
import { UrlImportSessionStore } from './url-import-session.store';
import { UrlImportController } from './url-import.controller';
import { UrlImportService } from './url-import.service';

@Module({
  imports: [
    AuthModule,
    AiGenerationModule,
    AwsModule,
    BusinessImagesModule,
    BusinessItemsModule,
    CategoriesModule,
    HasuraModule,
  ],
  controllers: [UrlImportController],
  providers: [UrlImportSessionStore, UrlImportService],
  exports: [UrlImportService],
})
export class UrlImportModule {}
