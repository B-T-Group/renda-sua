import { normalizeBusinessCountryCode } from '../commissions/business-account-type';
import { fallbackMarketAmounts } from '../agents/agent-pay-board.mapper';

/** Agent keep of customer delivery fees (base and per-km). */
export const AGENT_DELIVERY_SHARE_PERCENT = 80;

export interface AgentDeliveryMarketing {
  agentShareBasePercent: number;
  agentSharePerKmPercent: number;
}

export interface AgentReferralMarketing {
  currency: string;
  /** Retired legacy percentage of sales. */
  salePercent: null;
  netProfitPercent: number;
}

export interface MarketplaceAgentEarningsDto {
  countryCode: string | null;
  currency: string;
  delivery: AgentDeliveryMarketing;
  referral: AgentReferralMarketing;
}

export function currencyForAgentMarket(countryCode?: string | null): string {
  const code = normalizeBusinessCountryCode(countryCode);
  if (code === 'CA' || code === 'US') return 'CAD';
  return 'XAF';
}

export function buildAgentEarningsMarketing(input: {
  countryCode?: string | null;
}): MarketplaceAgentEarningsDto {
  const countryCode = normalizeBusinessCountryCode(input.countryCode);
  const currency = currencyForAgentMarket(countryCode);
  const amounts = fallbackMarketAmounts(currency);
  return {
    countryCode,
    currency,
    delivery: {
      agentShareBasePercent: AGENT_DELIVERY_SHARE_PERCENT,
      agentSharePerKmPercent: AGENT_DELIVERY_SHARE_PERCENT,
    },
    referral: {
      currency: amounts.currency,
      salePercent: null,
      netProfitPercent: 10,
    },
  };
}
