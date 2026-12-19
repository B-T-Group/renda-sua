import type { BusinessAccountType } from '../commissions/business-account-type';
import type { LaunchPromoPublicSummary } from '../launch-promo/launch-promo.types';
import type { MarketplaceAgentEarningsDto } from './marketplace-agent-earnings';

export type { MarketplaceAgentEarningsDto };

export interface MarketplaceLogoDto {
  id: string;
  name: string;
  logoUrl: string;
}

export interface MarketplacePublicStatsDto {
  clients: number;
  agents: number;
  merchants: number;
  products: number;
  cities: number;
  orders: number;
  setupMinutesMax: number;
  securePaymentsPercent: number;
  logos: MarketplaceLogoDto[];
}

export interface MarketplaceBusinessPlanDto {
  id: BusinessAccountType;
  commissionPercent: number;
}

export interface MarketplaceBusinessPricingDto {
  countryCode: string | null;
  itemCommissionPercent: number;
  restaurantCommissionPercent: number;
  plans: MarketplaceBusinessPlanDto[];
  launchPromo: LaunchPromoPublicSummary | null;
}
