import { Module } from '@nestjs/common';
import { LaunchPromoModule } from '../launch-promo/launch-promo.module';
import { MarketplacePublicController } from './marketplace-public.controller';
import { MarketplacePublicService } from './marketplace-public.service';

@Module({
  imports: [LaunchPromoModule],
  controllers: [MarketplacePublicController],
  providers: [MarketplacePublicService],
  exports: [MarketplacePublicService],
})
export class MarketplacePublicModule {}
