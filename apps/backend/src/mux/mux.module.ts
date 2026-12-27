import { Module } from '@nestjs/common';
import { HasuraModule } from '../hasura/hasura.module';
import { MuxApiService } from './mux-api.service';
import { ReelMuxCleanupService } from './reel-mux-cleanup.service';

@Module({
  imports: [HasuraModule],
  providers: [MuxApiService, ReelMuxCleanupService],
  exports: [MuxApiService, ReelMuxCleanupService],
})
export class MuxModule {}
