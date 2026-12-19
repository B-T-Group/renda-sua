import { Module } from '@nestjs/common';
import { HasuraModule } from '../hasura/hasura.module';
import { CommissionConfigService } from './commission-config.service';

@Module({
  imports: [HasuraModule],
  providers: [CommissionConfigService],
  exports: [CommissionConfigService],
})
export class CommissionConfigModule {}
