import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module';
import { LaunchPromoInternalController } from './launch-promo-internal.controller';
import { LaunchPromoService } from './launch-promo.service';

@Module({
  imports: [ConfigModule, DatabaseModule],
  controllers: [LaunchPromoInternalController],
  providers: [LaunchPromoService],
  exports: [LaunchPromoService],
})
export class LaunchPromoModule {}
