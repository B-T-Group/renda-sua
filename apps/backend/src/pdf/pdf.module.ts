import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CommissionConfigModule } from '../commissions/commission-config.module';
import { HasuraModule } from '../hasura/hasura.module';
import { ServicesModule } from '../services/services.module';
import { PdfController } from './pdf.controller';
import { PdfService } from './pdf.service';

@Module({
  imports: [CommissionConfigModule, ConfigModule, HasuraModule, ServicesModule],
  providers: [PdfService],
  controllers: [PdfController],
  exports: [PdfService],
})
export class PdfModule {}
