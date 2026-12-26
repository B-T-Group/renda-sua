import { Injectable, Logger } from '@nestjs/common';
import { resolveCurrencyFromCountry } from '../country-currency/country-currency.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { DEFAULT_REPRESENTATIVE_BASE_PERCENT } from '../representative-commission/representative-commission-grid.service';

export interface AgentContractCommissionLabels {
  repCommission: string;
  deliveryBase: string;
  revenuePerKm: string;
}

const DELIVERY_BASE_KEY = 'verified_agent_base_delivery_commission';
const DELIVERY_KM_KEY = 'verified_agent_per_km_delivery_commission';
const DELIVERY_FALLBACK = 80;
const GRID_FALLBACK = DEFAULT_REPRESENTATIVE_BASE_PERCENT;

interface ConfigRow {
  config_key?: string;
  country_code?: string | null;
  number_value?: number | string | null;
  boolean_value?: boolean | null;
  status?: string | null;
}

interface CommissionQuery {
  delivery?: ConfigRow[];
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
      queryVars(currency)
    );
    // Clause 4.1 is always a share of Rendasua's net profit, in every market.
    const value = data?.representative_commission_grids?.[0]?.base_percent;
    const percent =
      value == null || value === '' ? GRID_FALLBACK : Number(value);
    return labelsFrom(
      data ?? {},
      Number.isFinite(percent) && percent >= 0 && percent <= 100
        ? percent
        : GRID_FALLBACK
    );
  }
}

function labelsFrom(
  data: CommissionQuery,
  repCommission: number
): AgentContractCommissionLabels {
  return {
    // The BoldSign template already prints the % sign after this field.
    repCommission: String(Math.round(repCommission * 100) / 100),
    deliveryBase: percentLabel(deliveryPercent(data, DELIVERY_BASE_KEY)),
    revenuePerKm: percentLabel(deliveryPercent(data, DELIVERY_KM_KEY)),
  };
}

function fallbackLabels(): AgentContractCommissionLabels {
  return {
    repCommission: String(GRID_FALLBACK),
    deliveryBase: percentLabel(DELIVERY_FALLBACK),
    revenuePerKm: percentLabel(DELIVERY_FALLBACK),
  };
}

function queryVars(currency: string) {
  return {
    currency,
    at: new Date().toISOString(),
    deliveryKeys: [DELIVERY_BASE_KEY, DELIVERY_KM_KEY],
  };
}

function deliveryPercent(data: CommissionQuery, key: string): number {
  const rows = data.delivery ?? [];
  const global = rows.find((row) => row.config_key === key && !row.country_code);
  const any = rows.find((row) => row.config_key === key);
  return numberOr((global ?? any)?.number_value, DELIVERY_FALLBACK);
}

function numberOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function percentLabel(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return `${rounded}%`;
}

const COMMISSION_QUERY = `
  query AgentContractCommissionLabels(
    $currency: currency_enum!
    $at: timestamptz!
    $deliveryKeys: [String!]!
  ) {
    delivery: application_configurations(
      where: {
        config_key: { _in: $deliveryKeys }
        status: { _eq: "active" }
      }
    ) { config_key country_code number_value }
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
