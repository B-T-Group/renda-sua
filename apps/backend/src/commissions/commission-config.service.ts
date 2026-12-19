import { Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  DEFAULT_RESTAURANT_COMMISSION_PERCENT,
  ITEM_COMMISSION_CONFIG_KEY,
  RESTAURANT_COMMISSION_CONFIG_KEY,
  getDefaultItemCommissionPercent,
  normalizeBusinessCountryCode,
} from './business-account-type';

export interface ConfiguredCommissionRates {
  itemPercent: number;
  restaurantPercent: number;
}

interface ConfigRow {
  config_key: string;
  country_code: string | null;
  number_value: number | string | null;
}

const CACHE_TTL_MS = 60_000;

@Injectable()
export class CommissionConfigService {
  private readonly logger = new Logger(CommissionConfigService.name);
  private cache: { rows: ConfigRow[]; expiresAt: number } | null = null;

  constructor(private readonly hasuraSystemService: HasuraSystemService) {}

  clearCache(): void {
    this.cache = null;
  }

  private async loadConfigRows(): Promise<ConfigRow[]> {
    if (this.cache && this.cache.expiresAt > Date.now()) {
      return this.cache.rows;
    }
    try {
      const query = `
        query GetCommissionRateConfigs($keys: [String!]!) {
          application_configurations(
            where: {
              config_key: { _in: $keys }
              status: { _eq: "active" }
            }
          ) {
            config_key
            country_code
            number_value
          }
        }
      `;
      const res = await this.hasuraSystemService.executeQuery(query, {
        keys: [ITEM_COMMISSION_CONFIG_KEY, RESTAURANT_COMMISSION_CONFIG_KEY],
      });
      const rows: ConfigRow[] = Array.isArray(res?.application_configurations)
        ? res.application_configurations
        : [];
      this.cache = { rows, expiresAt: Date.now() + CACHE_TTL_MS };
      return rows;
    } catch (error: any) {
      this.logger.warn(
        `Failed to load commission rate configs from DB, using defaults: ${error?.message}`
      );
      return [];
    }
  }

  private resolveKey(
    rows: ConfigRow[],
    key: string,
    countryCode: string | null,
    fallback: number
  ): number {
    const parseValid = (val: unknown): number | null => {
      if (val == null || val === '') return null;
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
    };

    if (countryCode) {
      const countryRow = rows.find(
        (r) =>
          r.config_key === key &&
          normalizeBusinessCountryCode(r.country_code) === countryCode
      );
      const countryVal = parseValid(countryRow?.number_value);
      if (countryVal != null) return countryVal;
    }

    const globalRow = rows.find(
      (r) => r.config_key === key && (!r.country_code || r.country_code === '')
    );
    const globalVal = parseValid(globalRow?.number_value);
    if (globalVal != null) return globalVal;

    return fallback;
  }

  async getRatesForCountry(
    countryCode?: string | null
  ): Promise<ConfiguredCommissionRates> {
    const normalized = normalizeBusinessCountryCode(countryCode);
    const rows = await this.loadConfigRows();
    const itemPercent = this.resolveKey(
      rows,
      ITEM_COMMISSION_CONFIG_KEY,
      normalized,
      getDefaultItemCommissionPercent(normalized)
    );
    const restaurantPercent = this.resolveKey(
      rows,
      RESTAURANT_COMMISSION_CONFIG_KEY,
      normalized,
      DEFAULT_RESTAURANT_COMMISSION_PERCENT
    );
    return { itemPercent, restaurantPercent };
  }

  async getCommissionPercentForLocation(params: {
    countryCode?: string | null;
    isRestaurant?: boolean | null;
  }): Promise<number> {
    const rates = await this.getRatesForCountry(params.countryCode);
    return params.isRestaurant ? rates.restaurantPercent : rates.itemPercent;
  }
}
