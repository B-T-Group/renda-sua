import { Injectable, Logger } from '@nestjs/common';
import { resolveCurrencyFromCountry } from '../country-currency/country-currency.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  flagReader,
  readPortfolioEnabled,
  shouldReplaceLegacySalePay,
} from '../representative-commission/portfolio-commission-flag';

export interface AgentContractCommissionLabels {
  repCommission: string;
  deliveryBase: string;
  revenuePerKm: string;
}

const DELIVERY_BASE_KEY = 'verified_agent_base_delivery_commission';
const DELIVERY_KM_KEY = 'verified_agent_per_km_delivery_commission';
const SALE_PERCENT_KEY = 'sale_only_commission_percent';
const FLAG_KEY = 'representative_portfolio_commission_enabled';
const DELIVERY_FALLBACK = 80;
const SALE_FALLBACK = 1;
const GRID_FALLBACK = 10;

interface ConfigRow {
  config_key?: string;
  country_code?: string | null;
  number_value?: number | string | null;
  boolean_value?: boolean | null;
  status?: string | null;
}

interface CommissionQuery {
  delivery?: ConfigRow[];
  saleCountry?: ConfigRow[];
  saleGlobal?: ConfigRow[];
  flagCountry?: ConfigRow[];
  flagGlobal?: ConfigRow[];
  representative_commission_grids?: Array<{ base_percent?: number | string | null }>;
}

@Injectable()
export class AgentContractCommissionService {
  private readonly logger = new Logger(AgentContractCommissionService.name);

  constructor(private readonly hasura: HasuraSystemService) {}

  async labelsFor(country: string | null): Promise<AgentContractCommissionLabels> {
    try {
      return await this.loadLabels(country);
    } catch (error: any) {
      this.logger.warn(`Commission prefill fallback: ${error?.message}`);
      return fallbackLabels();
    }
  }

  private async loadLabels(
    country: string | null
  ): Promise<AgentContractCommissionLabels> {
    const currency = await resolveCurrencyFromCountry(country, (query, variables) =>
      this.hasura.executeQuery(query, variables)
    );
    const data = await this.hasura.executeQuery<CommissionQuery>(
      COMMISSION_QUERY,
      queryVars(country, currency)
    );
    return labelsFrom(data, await this.repPercent(country, data));
  }

  private async repPercent(
    country: string | null,
    data: CommissionQuery
  ): Promise<number> {
    const enabled = await readPortfolioEnabled(
      flagReader(configLookups(data)),
      country
    );
    const grid = data.representative_commission_grids?.[0];
    if (shouldReplaceLegacySalePay(enabled, new Date(), !!grid)) {
      return numberOr(grid?.base_percent, GRID_FALLBACK);
    }
    return salePercent(data);
  }
}

function labelsFrom(
  data: CommissionQuery,
  repCommission: number
): AgentContractCommissionLabels {
  return {
    repCommission: percentLabel(repCommission),
    deliveryBase: percentLabel(deliveryPercent(data, DELIVERY_BASE_KEY)),
    revenuePerKm: percentLabel(deliveryPercent(data, DELIVERY_KM_KEY)),
  };
}

function fallbackLabels(): AgentContractCommissionLabels {
  return {
    repCommission: percentLabel(SALE_FALLBACK),
    deliveryBase: percentLabel(DELIVERY_FALLBACK),
    revenuePerKm: percentLabel(DELIVERY_FALLBACK),
  };
}

function queryVars(country: string | null, currency: string) {
  return {
    country: country ?? '',
    currency,
    at: new Date().toISOString(),
    deliveryKeys: [DELIVERY_BASE_KEY, DELIVERY_KM_KEY],
    saleKey: SALE_PERCENT_KEY,
    flagKey: FLAG_KEY,
  };
}

function deliveryPercent(data: CommissionQuery, key: string): number {
  const rows = data.delivery ?? [];
  const global = rows.find((row) => row.config_key === key && !row.country_code);
  const any = rows.find((row) => row.config_key === key);
  return numberOr((global ?? any)?.number_value, DELIVERY_FALLBACK);
}

function salePercent(data: CommissionQuery): number {
  const country = data.saleCountry?.[0]?.number_value;
  if (country != null && country !== '') return numberOr(country, SALE_FALLBACK);
  return numberOr(data.saleGlobal?.[0]?.number_value, SALE_FALLBACK);
}

function numberOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function percentLabel(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return `${rounded}%`;
}

function configLookups(data: CommissionQuery) {
  return {
    getConfigurationByKey: async () => flagRow(data.flagCountry?.[0]),
    getGlobalConfigurationByKey: async () => flagRow(data.flagGlobal?.[0]),
  };
}

function flagRow(row?: ConfigRow): { boolean_value?: boolean; status?: string } | null {
  if (!row) return null;
  return {
    boolean_value: row.boolean_value ?? undefined,
    status: row.status ?? undefined,
  };
}

const COMMISSION_QUERY = `
  query AgentContractCommissionLabels(
    $country: String!
    $currency: currency_enum!
    $at: timestamptz!
    $deliveryKeys: [String!]!
    $saleKey: String!
    $flagKey: String!
  ) {
    delivery: application_configurations(
      where: {
        config_key: { _in: $deliveryKeys }
        status: { _eq: "active" }
      }
    ) { config_key country_code number_value }
    saleCountry: application_configurations(
      where: {
        config_key: { _eq: $saleKey }
        country_code: { _eq: $country }
        status: { _eq: "active" }
      }
      limit: 1
    ) { number_value }
    saleGlobal: application_configurations(
      where: {
        config_key: { _eq: $saleKey }
        country_code: { _is_null: true }
        status: { _eq: "active" }
      }
      limit: 1
    ) { number_value }
    flagCountry: application_configurations(
      where: {
        config_key: { _eq: $flagKey }
        country_code: { _eq: $country }
        status: { _eq: "active" }
      }
      limit: 1
    ) { boolean_value status }
    flagGlobal: application_configurations(
      where: {
        config_key: { _eq: $flagKey }
        country_code: { _is_null: true }
        status: { _eq: "active" }
      }
      limit: 1
    ) { boolean_value status }
    representative_commission_grids(
      where: {
        currency: { _eq: $currency }
        effective_from: { _lte: $at }
        _or: [{ effective_to: { _is_null: true } }, { effective_to: { _gt: $at } }]
      }
      order_by: { effective_from: desc }
      limit: 1
    ) { base_percent }
  }
`;
