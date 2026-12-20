import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { isUuid } from '../common/uuid.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { RbacService } from '../rbac/rbac.service';
import {
  activeInventoryCount,
  BOOST_ACTIVE_INVENTORY_WHERE,
  pickDefaultBoostLocation,
} from './boost-location-inventory.util';

export interface BoostScope {
  /** The business whose boosts are read or changed. */
  businessId: string;
  /** True when a superuser acts for a business that is not their own. */
  isOnBehalf: boolean;
  callerUserId: string;
}

export interface BoostCaller {
  userId: string;
  /** The caller's own business, if they own one. */
  ownBusinessId: string | null;
}

const BOOST_OWNER_GQL = `
  query BoostOwnerBusiness($id: uuid!) {
    business_boosts_by_pk(id: $id) { id business_id }
  }
`;

const BUSINESS_GQL = `
  query BoostTargetBusiness($businessId: uuid!) {
    businesses_by_pk(id: $businessId) { id name }
  }
`;

// business_locations(business_id) via idx_business_locations_business; active inventory count per
// location through business_locations.business_inventory (idx_business_inventory_location).
const TARGET_LOCATIONS_GQL = `
  query BoostTargetLocations($businessId: uuid!, $activeWhere: business_inventory_bool_exp!) {
    business_locations(
      where: { business_id: { _eq: $businessId }, is_active: { _eq: true } }
      order_by: [{ is_primary: desc }, { name: asc }]
    ) {
      id name is_active is_primary location_type
      address { city state country latitude longitude }
      active_inventory: business_inventory_aggregate(where: $activeWhere) { aggregate { count } }
    }
  }
`;

interface TargetLocationRow {
  id: string;
  name: string;
  is_active: boolean | null;
  is_primary: boolean | null;
  location_type: string | null;
  active_inventory?: { aggregate?: { count?: number | null } | null } | null;
  address: { city?: string | null; state?: string | null; country?: string | null; latitude?: number | string | null; longitude?: number | string | null } | null;
}

const noBusiness = () => new HttpException({ success: false, error: 'User has no business' }, HttpStatus.FORBIDDEN);

function num(v: number | string | null | undefined): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Who a boost request acts for. A business owner always acts for their own business; a superuser
 * may pass another business id (query/body) or open any boost by id, and then acts for that business.
 */
@Injectable()
export class BoostScopeService {
  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly rbac: RbacService
  ) {}

  async isSuperuser(userId: string): Promise<boolean> {
    return (await this.rbac.getEffectiveAccess(userId)).isSuperuser === true;
  }

  /**
   * Business-level routes (packages, catalog preview, list, create, target).
   * - No requested business, or the caller's own: existing behaviour (must own a business, else 403).
   * - Another business: superuser only (else 403); the business must exist (else 404).
   */
  async resolveBoostScope(caller: BoostCaller, requestedBusinessId?: string | null): Promise<BoostScope> {
    const requested = (requestedBusinessId ?? '').trim();
    if (!requested || (caller.ownBusinessId && requested.toLowerCase() === caller.ownBusinessId.toLowerCase())) {
      if (!caller.ownBusinessId) throw noBusiness();
      return { businessId: caller.ownBusinessId, isOnBehalf: false, callerUserId: caller.userId };
    }
    if (!(await this.isSuperuser(caller.userId))) {
      if (!caller.ownBusinessId) throw noBusiness();
      throw new ForbiddenException('Only a superuser can boost another business');
    }
    if (!isUuid(requested)) throw new BadRequestException('businessId must be a UUID');
    const business = await this.loadBusiness(requested);
    if (!business) throw new NotFoundException('Business not found');
    return { businessId: business.id, isOnBehalf: true, callerUserId: caller.userId };
  }

  /**
   * Boost-level routes (:id, stats, pay, cancel, delete, refund, resubmit, unspent).
   * Returns the boost's business id when the caller owns it or is a superuser; otherwise 403.
   */
  async resolveBoostBusinessForId(caller: BoostCaller, boostId: string): Promise<string> {
    if (!isUuid(boostId)) {
      // Left to the route pipe / service, as before.
      if (!caller.ownBusinessId) throw noBusiness();
      return caller.ownBusinessId;
    }
    const res = await this.hasura.executeQuery<{ business_boosts_by_pk: { id: string; business_id: string } | null }>(
      BOOST_OWNER_GQL,
      { id: boostId }
    );
    const boost = res?.business_boosts_by_pk;
    if (!boost) {
      // Unknown boost: keep the existing responses (404 from the services, 403 when the caller has no business).
      if (!caller.ownBusinessId) {
        if (await this.isSuperuser(caller.userId)) throw new NotFoundException('Boost not found');
        throw noBusiness();
      }
      return caller.ownBusinessId;
    }
    if (caller.ownBusinessId && boost.business_id === caller.ownBusinessId) return boost.business_id;
    if (await this.isSuperuser(caller.userId)) return boost.business_id;
    if (!caller.ownBusinessId) throw noBusiness();
    throw new ForbiddenException('Not your boost');
  }

  /**
   * Like {@link resolveBoostBusinessForId}, plus who is acting: `pausedBy` is 'superuser' when a
   * superuser acts on a business that is not their own, else 'business'.
   */
  async resolveBoostActorForId(
    caller: BoostCaller,
    boostId: string
  ): Promise<{ businessId: string; pausedBy: 'business' | 'superuser' }> {
    const businessId = await this.resolveBoostBusinessForId(caller, boostId);
    const onBehalf = !(caller.ownBusinessId && businessId === caller.ownBusinessId);
    return { businessId, pausedBy: onBehalf ? 'superuser' : 'business' };
  }

  /** The business and its active stores, so the boost create screen works when acting for another business. */
  async getTarget(businessId: string) {
    const [business, locations] = await Promise.all([
      this.loadBusiness(businessId),
      this.hasura.executeQuery<{ business_locations: TargetLocationRow[] }>(TARGET_LOCATIONS_GQL, { businessId, activeWhere: BOOST_ACTIVE_INVENTORY_WHERE }),
    ]);
    if (!business) throw new NotFoundException('Business not found');
    const rows = locations?.business_locations ?? [];
    return {
      id: business.id,
      name: business.name,
      // Location a new boost should default to: primary if it has active items, else the first that
      // has some, else null (nothing to advertise).
      default_location_id: pickDefaultBoostLocation(rows)?.id ?? null,
      locations: rows.map((l) => {
        const activeCount = activeInventoryCount(l);
        const a = l.address ?? null;
        const lat = num(a?.latitude);
        const lng = num(a?.longitude);
        return {
          id: l.id,
          name: l.name,
          is_active: l.is_active !== false,
          is_primary: l.is_primary === true,
          location_type: l.location_type ?? null,
          active_inventory_count: activeCount,
          has_active_inventory: activeCount > 0,
          city: a?.city ?? null,
          latitude: lat,
          longitude: lng,
          address: a
            ? { city: a.city ?? null, state: a.state ?? null, country: a.country ?? null, latitude: lat, longitude: lng }
            : null,
        };
      }),
    };
  }

  private async loadBusiness(businessId: string): Promise<{ id: string; name: string } | null> {
    const res = await this.hasura.executeQuery<{ businesses_by_pk: { id: string; name: string } | null }>(BUSINESS_GQL, {
      businessId,
    });
    return res?.businesses_by_pk ?? null;
  }
}
