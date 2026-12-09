import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DelegationAccessService } from '../delegations/delegation-access.service';
import { DELEGATION_PERMISSIONS } from '../delegations/delegation.constants';
import { LocationDelegationsFlagService } from '../delegations/location-delegations-flag.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { LOCATION_TABLES_OWNER_QUERY } from './location-tables.queries';

export type LocationTablesMode = 'read' | 'manage';

export interface LocationTablesActor {
  userId: string;
  locationId: string;
  businessId: string;
  via: 'owner' | 'delegate';
}

/**
 * Who may read or change a location's tables: the business owner, or a
 * delegate of that same location (X-Active-Delegation) whose role grants
 * `delegation.orders.read` (list) or `delegation.orders.manage` (writes),
 * the permissions that already cover confirming and assigning tables.
 * Same pattern as the dedicated-agents location endpoints.
 */
@Injectable()
export class LocationTablesAccessService {
  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly delegationAccess: DelegationAccessService,
    private readonly delegationsFlag: LocationDelegationsFlagService
  ) {}

  async resolve(locationId: string, mode: LocationTablesMode): Promise<LocationTablesActor> {
    const userId = this.hasuraUserService.getUserId();
    if (!userId || userId === 'anonymous') {
      throw new ForbiddenException('Authentication required');
    }
    const res = await this.hasuraSystemService.executeQuery<{
      business_locations_by_pk: {
        id: string;
        business_id: string;
        business: { user_id: string | null } | null;
      } | null;
    }>(LOCATION_TABLES_OWNER_QUERY, { locationId });
    const location = res?.business_locations_by_pk;
    if (!location) throw new NotFoundException('Location not found');
    if (location.business?.user_id === userId) {
      return { userId, locationId, businessId: location.business_id, via: 'owner' };
    }
    const delegationId = this.hasuraUserService.resolveContext().activeDelegation?.trim();
    if (!delegationId || !(await this.delegationsFlag.isEnabled())) {
      throw new ForbiddenException('Not allowed to manage this location');
    }
    const grant = await this.delegationAccess.resolve(userId, delegationId);
    if (grant.locationId !== locationId || grant.businessId !== location.business_id) {
      throw new ForbiddenException('Not allowed to manage this location');
    }
    await this.delegationAccess.assertHasPermission(grant, [
      mode === 'manage'
        ? DELEGATION_PERMISSIONS.ORDERS_MANAGE
        : DELEGATION_PERMISSIONS.ORDERS_READ,
    ]);
    return { userId, locationId, businessId: location.business_id, via: 'delegate' };
  }
}
