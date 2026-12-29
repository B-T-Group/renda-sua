import { Global, Module } from '@nestjs/common';
import { HasuraModule } from '../hasura/hasura.module';
import { MerchantPresenceService } from './merchant-presence.service';

@Global()
@Module({
  imports: [HasuraModule],
  providers: [MerchantPresenceService],
  exports: [MerchantPresenceService],
})
export class MerchantPresenceModule {}
