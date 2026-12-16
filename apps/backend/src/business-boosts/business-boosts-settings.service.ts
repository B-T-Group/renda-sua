import { Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import type { BoostPackageRow } from './business-boost-pricing';

export const BUSINESS_BOOST_FEE_PERCENT_KEY = 'business_boost_fee_percent';
/** Used only when the config row is missing (seeded by migration 20261216201500). */
export const DEFAULT_BUSINESS_BOOST_FEE_PERCENT = 20;

const PACKAGES_GQL = `
  query BusinessBoostPackages {
    business_boost_packages(where: { is_active: { _eq: true } }, order_by: [{ sort_order: asc }, { id: asc }]) {
      id name_en name_fr xaf_price cad_price cad_ad_spend duration_days sort_order is_active
    }
  }
`;

const PACKAGE_GQL = `
  query BusinessBoostPackage($id: String!) {
    business_boost_packages_by_pk(id: $id) {
      id name_en name_fr xaf_price cad_price cad_ad_spend duration_days sort_order is_active
    }
  }
`;

// idx_application_configurations_active (config_key, country_code) WHERE status = 'active'.
const FEE_GQL = `
  query BusinessBoostFeePercent($key: String!, $countries: [String!]!) {
    application_configurations(
      where: {
        config_key: { _eq: $key }
        status: { _eq: "active" }
        _or: [{ country_code: { _is_null: true } }, { country_code: { _in: $countries } }]
      }
    ) { country_code number_value }
  }
`;

/** Editable boost settings: packages table + fee % in application_configurations. */
@Injectable()
export class BusinessBoostsSettingsService {
  constructor(private readonly hasura: HasuraSystemService) {}

  async listActivePackages(): Promise<BoostPackageRow[]> {
    const res = await this.hasura.executeQuery<{ business_boost_packages: BoostPackageRow[] }>(PACKAGES_GQL);
    return res?.business_boost_packages ?? [];
  }

  async getActivePackage(id: string): Promise<BoostPackageRow | null> {
    const res = await this.hasura.executeQuery<{ business_boost_packages_by_pk: BoostPackageRow | null }>(
      PACKAGE_GQL,
      { id }
    );
    const pkg = res?.business_boost_packages_by_pk ?? null;
    return pkg && pkg.is_active !== false ? pkg : null;
  }

  /** Country row first, then the global row, then 20 %. */
  async getFeePercent(countryCode?: string | null): Promise<number> {
    const country = (countryCode || '').trim().toUpperCase();
    const res = await this.hasura.executeQuery<{
      application_configurations: Array<{ country_code: string | null; number_value: number | string | null }>;
    }>(FEE_GQL, { key: BUSINESS_BOOST_FEE_PERCENT_KEY, countries: country ? [country] : [] });
    return pickFeePercent(res?.application_configurations ?? [], country);
  }
}

export function pickFeePercent(
  rows: Array<{ country_code: string | null; number_value: number | string | null }>,
  country: string
): number {
  const valid = (row?: { number_value: number | string | null }) => {
    const n = Number(row?.number_value);
    return row && row.number_value != null && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
  };
  const countryRow = country ? rows.find((r) => r.country_code?.toUpperCase() === country) : undefined;
  return valid(countryRow) ?? valid(rows.find((r) => r.country_code == null)) ?? DEFAULT_BUSINESS_BOOST_FEE_PERCENT;
}
