import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { normalizeCountryCode, resolveCurrencyFromCountry } from '../country-currency/country-currency.util';
import { resolveCountryCity } from './boost-city.util';
import { isUuid } from '../common/uuid.util';
import { BOOST_FEE_TAX_INCLUDED } from './business-boost-pricing';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { assertBoostEligibility, loadBoostEligibility, type BoostEligibility } from './boost-eligibility';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import {
  assertBoostTransition,
  boostStatusesThatCanReach,
  BUSINESS_BOOST_STATUS_TIMESTAMP,
  type BusinessBoostStatus,
  InvalidBoostTransitionError,
  isBusinessBoostStatus,
} from './business-boost-status';
import {
  type BoostCurrency,
  isBoostCurrency,
  publicBoostQuote,
  quoteBoostPackage,
} from './business-boost-pricing';
import { BusinessBoostsSettingsService } from './business-boosts-settings.service';
import type { CreateBusinessBoostDto } from './dto/create-business-boost.dto';
import {
  activeInventoryCount,
  BOOST_ACTIVE_INVENTORY_WHERE,
  BOOST_BUSINESS_NO_ACTIVE_ITEMS,
  BOOST_LOCATION_NO_ACTIVE_ITEMS,
  pickDefaultBoostLocation,
} from './boost-location-inventory.util';

/** Columns the business may read (matches the Hasura business select permission). */
export const BUSINESS_BOOST_PUBLIC_FIELDS = `
  id business_id business_location_id package_id status currency
  ad_budget_amount fee_amount total_amount meta_spend_cad meta_spend_to_date_cad duration_days
  languages custom_text website_url contact_phone target_mode target_city target_country target_radius_km payment_rail
  paid_at submitted_at activated_at paused_at paused_by starts_at ends_at completed_at rejected_at refunded_at cancelled_at
  rejection_reason unspent_choice refund_amount meta_last_synced_at meta_insights_totals created_at updated_at
`;

const LOCATION_GQL = `
  query BoostLocation($id: uuid!) {
    business_locations_by_pk(id: $id) {
      id business_id name is_active
      address { city state country latitude longitude }
    }
  }
`;

// Active locations of the business (idx_business_locations_business), each with its active inventory
// count through business_locations.business_inventory (idx_business_inventory_location).
const BUSINESS_LOCATIONS_WITH_INVENTORY_GQL = `
  query BoostBusinessLocationsWithInventory($businessId: uuid!, $activeWhere: business_inventory_bool_exp!) {
    business_locations(
      where: { business_id: { _eq: $businessId }, is_active: { _eq: true } }
      order_by: [{ is_primary: desc }, { name: asc }]
    ) {
      id business_id name is_active is_primary
      address { city state country latitude longitude }
      active_inventory: business_inventory_aggregate(where: $activeWhere) { aggregate { count } }
    }
  }
`;

const INSERT_BOOST_GQL = `
  mutation InsertBusinessBoost($object: business_boosts_insert_input!) {
    insert_business_boosts_one(object: $object) { ${BUSINESS_BOOST_PUBLIC_FIELDS} }
  }
`;

// idx_business_boosts_business_created (business_id, created_at DESC).
const LIST_GQL = `
  query MyBusinessBoosts($businessId: uuid!, $limit: Int!, $offset: Int!) {
    business_boosts(
      where: { business_id: { _eq: $businessId } }
      order_by: [{ created_at: desc }]
      limit: $limit
      offset: $offset
    ) { ${BUSINESS_BOOST_PUBLIC_FIELDS} }
  }
`;

const GET_GQL = `
  query BusinessBoost($id: uuid!) {
    business_boosts_by_pk(id: $id) { ${BUSINESS_BOOST_PUBLIC_FIELDS} }
  }
`;

const TRANSITION_GQL = `
  mutation TransitionBusinessBoost($id: uuid!, $from: [String!]!, $set: business_boosts_set_input!) {
    update_business_boosts(where: { id: { _eq: $id }, status: { _in: $from } }, _set: $set) {
      returning { id status }
    }
  }
`;

export const MAX_BOOST_LIST = 50;

interface BoostLocationRow {
  id: string;
  business_id: string;
  name: string;
  is_active: boolean | null;
  is_primary?: boolean | null;
  address: { city?: string | null; state?: string | null; country?: string | null; latitude?: number | null; longitude?: number | null } | null;
  active_inventory?: { aggregate?: { count?: number | null } | null } | null;
}

@Injectable()
export class BusinessBoostsService {
  private readonly logger = new Logger(BusinessBoostsService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly settings: BusinessBoostsSettingsService,
    private readonly paymentRouting: PaymentRoutingService
  ) {}

  /** The currency a business pays boosts in: XAF (CM/GA…) or CAD (Canada). */
  async resolveBusinessCurrency(businessId: string): Promise<{ currency: BoostCurrency; country: string | null }> {
    const country = await this.paymentRouting.getBusinessCountryCode(businessId);
    const currency = await resolveCurrencyFromCountry(country, (q, v) => this.hasura.executeQuery(q, v));
    if (!isBoostCurrency(currency)) {
      throw new BadRequestException(`Boosts are not available in ${currency}`);
    }
    return { currency, country };
  }

  getEligibility(businessId: string): Promise<BoostEligibility> {
    return loadBoostEligibility(this.hasura, this.paymentRouting, businessId);
  }

  /** Re-checked before every action that starts, pays for or restarts a boost. */
  async assertEligible(businessId: string): Promise<void> {
    assertBoostEligibility(await this.getEligibility(businessId));
  }

  /** Packages with budget, fee and total in the business's currency (no fee %, no Meta spend). */
  async listPackagesForBusiness(businessId: string) {
    await this.assertEligible(businessId);
    const [{ currency, country }, packages] = await Promise.all([
      this.resolveBusinessCurrency(businessId),
      this.settings.listActivePackages(),
    ]);
    const feePercent = await this.settings.getFeePercent(country);
    return packages.map((pkg) => publicBoostQuote(quoteBoostPackage(pkg, currency, feePercent)));
  }

  async createDraft(params: { businessId: string; userId: string; dto: CreateBusinessBoostDto }) {
    const { businessId, userId, dto } = params;
    await this.assertEligible(businessId);
    // A boost links to /store/<locationId>: only a location with active items can be boosted.
    const location = await this.resolveBoostLocation(businessId, dto.businessLocationId);
    const [pkg, { currency, country }] = await Promise.all([
      this.settings.getActivePackage(dto.packageId),
      this.resolveBusinessCurrency(businessId),
    ]);
    const addr = location.address ?? {};
    const targetMode = dto.targetMode ?? 'area';
    let targetCity: string | null = null;
    let targetCountry: string | null = null;
    let targetRadiusKm: number | null = null;
    if (targetMode === 'city') {
      const requestedCity = (dto.targetCity ?? '').trim();
      if (!requestedCity) {
        throw new BadRequestException('Select a city to target');
      }
      const merchantCountry = normalizeCountryCode(addr.country) ?? normalizeCountryCode(country);
      if (!merchantCountry) {
        throw new BadRequestException('Add your store country before targeting a city');
      }
      const canonicalCity = resolveCountryCity(merchantCountry, requestedCity);
      if (!canonicalCity) {
        throw new BadRequestException('Selected city must be in your store country');
      }
      targetCity = canonicalCity;
      targetCountry = merchantCountry;
    } else {
      const hasCoords = Number.isFinite(Number(addr.latitude)) && Number.isFinite(Number(addr.longitude))
        && addr.latitude != null && addr.longitude != null;
      if (!hasCoords && !addr.city) {
        throw new BadRequestException('Add your store address before boosting it');
      }
      targetRadiusKm = dto.targetRadiusKm ?? 10;
    }
    if (!pkg) throw new BadRequestException('Invalid boost package');
    const feePercent = await this.settings.getFeePercent(country);
    const quote = quoteBoostPackage(pkg, currency, feePercent);
    const object = {
      business_id: businessId,
      business_location_id: location.id,
      package_id: pkg.id,
      created_by_user_id: userId,
      status: 'draft',
      currency,
      ad_budget_amount: quote.ad_budget_amount,
      fee_percent: quote.fee_percent,
      fee_amount: quote.fee_amount,
      total_amount: quote.total_amount,
      meta_spend_cad: quote.meta_spend_cad,
      duration_days: quote.duration_days,
      languages: normalizeLanguages(dto.languages, currency),
      custom_text: trimOrNull(dto.customText, 500),
      website_url: normalizeWebsite(dto.websiteUrl),
      contact_phone: trimOrNull(dto.contactPhone, 40),
      target_mode: targetMode,
      target_city: targetCity,
      target_country: targetCountry,
      target_radius_km: targetRadiusKm,
    };
    const res = await this.hasura.executeMutation<{ insert_business_boosts_one: Record<string, unknown> }>(
      INSERT_BOOST_GQL,
      { object }
    );
    return { ...res.insert_business_boosts_one, fee_tax_included: BOOST_FEE_TAX_INCLUDED };
  }

  async listForBusiness(businessId: string, limit = 20, offset = 0) {
    const res = await this.hasura.executeQuery<{ business_boosts: unknown[] }>(LIST_GQL, {
      businessId,
      limit: Math.min(Math.max(1, Math.floor(limit) || 20), MAX_BOOST_LIST),
      offset: Math.max(0, Math.floor(offset) || 0),
    });
    return (res?.business_boosts ?? []).map((b) => ({ ...(b as Record<string, unknown>), fee_tax_included: BOOST_FEE_TAX_INCLUDED }));
  }

  async getForBusiness(businessId: string, boostId: string) {
    if (!isUuid(boostId)) throw new NotFoundException('Boost not found');
    const res = await this.hasura.executeQuery<{ business_boosts_by_pk: { business_id: string } | null }>(
      GET_GQL,
      { id: boostId }
    );
    const boost = res?.business_boosts_by_pk;
    if (!boost) throw new NotFoundException('Boost not found');
    if (boost.business_id !== businessId) throw new ForbiddenException('Not your boost');
    return { ...boost, fee_tax_included: BOOST_FEE_TAX_INCLUDED };
  }

  /**
   * Atomic status change: only applies when the row is still in a status that may reach `to`.
   * Returns false when another worker already moved it (idempotent callers treat that as done).
   */
  async transition(
    boostId: string,
    to: BusinessBoostStatus,
    extra: Record<string, unknown> = {},
    expectedFrom?: BusinessBoostStatus
  ): Promise<boolean> {
    if (expectedFrom) assertBoostTransition(expectedFrom, to);
    const from = expectedFrom ? [expectedFrom] : boostStatusesThatCanReach(to);
    if (from.length === 0) throw new InvalidBoostTransitionError('any', to);
    const stampCol = BUSINESS_BOOST_STATUS_TIMESTAMP[to];
    const set: Record<string, unknown> = { ...extra, status: to };
    if (stampCol && set[stampCol] === undefined) set[stampCol] = new Date().toISOString();
    const res = await this.hasura.executeMutation<{
      update_business_boosts: { returning: Array<{ id: string; status: string }> };
    }>(TRANSITION_GQL, { id: boostId, from, set });
    const row = res?.update_business_boosts?.returning?.[0];
    if (row && isBusinessBoostStatus(row.status)) {
      this.logger.log(`Boost ${boostId} → ${to}`);
      return true;
    }
    return false;
  }

  /** Business-safe boost row, or null. */
  async getPublicBoost(boostId: string): Promise<Record<string, unknown> | null> {
    if (!isUuid(boostId)) return null;
    const res = await this.hasura.executeQuery<{ business_boosts_by_pk: Record<string, unknown> | null }>(GET_GQL, { id: boostId });
    return res?.business_boosts_by_pk ?? null;
  }

  /**
   * The location a new boost promotes. Explicit businessLocationId: must belong to the business, be
   * active, and have at least one active sellable inventory row (else 400). Omitted: the primary
   * location when it has active inventory, else the first active location that has some (else 400).
   */
  private async resolveBoostLocation(businessId: string, requestedId?: string | null): Promise<BoostLocationRow> {
    const requested = (requestedId ?? '').trim();
    if (requested && !isUuid(requested)) throw new BadRequestException('Invalid location');
    const res = await this.hasura.executeQuery<{ business_locations: BoostLocationRow[] }>(
      BUSINESS_LOCATIONS_WITH_INVENTORY_GQL,
      { businessId, activeWhere: BOOST_ACTIVE_INVENTORY_WHERE }
    );
    const locations = res?.business_locations ?? [];
    if (requested) {
      const location = locations.find((l) => l.id.toLowerCase() === requested.toLowerCase()) ?? null;
      if (!location) {
        // Not an active location of this business: keep the existing 404 / inactive responses.
        const existing = await this.loadLocation(requested);
        if (!existing || existing.business_id !== businessId) throw new NotFoundException('Location not found');
        if (existing.is_active === false) throw new BadRequestException('This location is not active');
        throw new NotFoundException('Location not found');
      }
      if (location.business_id !== businessId) throw new NotFoundException('Location not found');
      if (activeInventoryCount(location) === 0) throw new BadRequestException(BOOST_LOCATION_NO_ACTIVE_ITEMS);
      return location;
    }
    const picked = pickDefaultBoostLocation(locations);
    if (!picked) {
      throw new BadRequestException(locations.length === 0 ? 'No active location to boost' : BOOST_BUSINESS_NO_ACTIVE_ITEMS);
    }
    return picked;
  }

  private async loadLocation(id: string) {
    const res = await this.hasura.executeQuery<{
      business_locations_by_pk: {
        id: string;
        business_id: string;
        name: string;
        is_active: boolean | null;
        address: { city?: string | null; state?: string | null; country?: string | null; latitude?: number | null; longitude?: number | null } | null;
      } | null;
    }>(LOCATION_GQL, { id });
    return res?.business_locations_by_pk ?? null;
  }
}

export function normalizeLanguages(input: string[] | undefined, currency: BoostCurrency): string[] {
  const allowed = ['fr', 'en'];
  const picked = Array.from(new Set((input ?? []).map((l) => String(l).toLowerCase()).filter((l) => allowed.includes(l))));
  if (picked.length > 0) return picked;
  // Default: French first in XAF markets, English first in Canada; both by default.
  return currency === 'CAD' ? ['en', 'fr'] : ['fr', 'en'];
}

export function trimOrNull(value: string | null | undefined, max: number): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/** http(s) only; bare domains get https://. Anything else is refused. */
export function normalizeWebsite(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new BadRequestException('Website must be a valid http(s) URL');
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) {
    throw new BadRequestException('Website must be a valid http(s) URL');
  }
  return url.toString().slice(0, 500);
}
