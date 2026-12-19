import { Module } from '@nestjs/common';
import { CommissionConfigModule } from '../commissions/commission-config.module';
import { LaunchPromoModule } from '../launch-promo/launch-promo.module';
import { MarketplacePublicController } from './marketplace-public.controller';
import { MarketplacePublicService } from './marketplace-public.service';

@Module({
  imports: [CommissionConfigModule, LaunchPromoModule],
  controllers: [MarketplacePublicController],
  providers: [MarketplacePublicService],
  exports: [MarketplacePublicService],
})
export class MarketplacePublicModule {}
