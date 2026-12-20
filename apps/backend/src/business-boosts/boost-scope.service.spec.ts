import { BadRequestException, ForbiddenException, HttpException, NotFoundException } from '@nestjs/common';
import { BoostScopeService } from './boost-scope.service';

const OWN = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const MISSING = '44444444-4444-4444-8444-444444444444';
const BOOST = '55555555-5555-4555-8555-555555555555';
const LOC = '11111111-1111-4111-8111-111111111111';

const owner = { userId: 'owner-user', ownBusinessId: OWN };
const superNoBiz = { userId: 'super-user', ownBusinessId: null };
const clientNoBiz = { userId: 'client-user', ownBusinessId: null };

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    if (e instanceof HttpException) return e.getStatus();
    throw e;
  }
}

describe('BoostScopeService', () => {
  const hasura = { executeQuery: jest.fn() };
  const rbac = { getEffectiveAccess: jest.fn() };
  let svc: BoostScopeService;
  let superusers: Set<string>;
  let boostBusiness: string | null;

  beforeEach(() => {
    jest.resetAllMocks();
    svc = new BoostScopeService(hasura as never, rbac as never);
    superusers = new Set(['super-user']);
    boostBusiness = OTHER;
    rbac.getEffectiveAccess.mockImplementation(async (id: string) => ({ isSuperuser: superusers.has(id) }));
    hasura.executeQuery.mockImplementation(async (q: string, v: any) => {
      if (q.includes('BoostOwnerBusiness')) return { business_boosts_by_pk: boostBusiness ? { id: v.id, business_id: boostBusiness } : null };
      if (q.includes('BoostTargetBusiness')) return { businesses_by_pk: v.businessId === MISSING ? null : { id: v.businessId, name: 'Blasong' } };
      if (q.includes('BoostTargetLocations')) {
        return {
          business_locations: [
            { id: LOC, name: 'Main', is_active: true, is_primary: true, location_type: 'store', address: { city: 'Yaoundé', state: 'Centre', country: 'CM', latitude: '3.86', longitude: '11.52' }, active_inventory: { aggregate: { count: 0 } } },
            { id: 'l2', name: 'No address', is_active: true, is_primary: false, location_type: 'store', address: null, active_inventory: { aggregate: { count: 4 } } },
          ],
        };
      }
      return {};
    });
  });

  describe('resolveBoostScope', () => {
    it('owner without businessId keeps their own business (no RBAC lookup)', async () => {
      await expect(svc.resolveBoostScope(owner)).resolves.toEqual({ businessId: OWN, isOnBehalf: false, callerUserId: 'owner-user' });
      expect(rbac.getEffectiveAccess).not.toHaveBeenCalled();
    });

    it('owner passing their own businessId keeps existing behaviour', async () => {
      await expect(svc.resolveBoostScope(owner, OWN.toUpperCase())).resolves.toMatchObject({ businessId: OWN, isOnBehalf: false });
      expect(rbac.getEffectiveAccess).not.toHaveBeenCalled();
    });

    it('owner with no businessId and no business -> 403 (unchanged)', async () => {
      expect(await status(svc.resolveBoostScope(clientNoBiz))).toBe(403);
    });

    it('regular business user passing another businessId -> 403', async () => {
      await expect(svc.resolveBoostScope(owner, OTHER)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('regular user with no business passing a businessId -> 403', async () => {
      expect(await status(svc.resolveBoostScope(clientNoBiz, OTHER))).toBe(403);
    });

    it('superuser with no business acting for another business -> that business', async () => {
      await expect(svc.resolveBoostScope(superNoBiz, OTHER)).resolves.toEqual({ businessId: OTHER, isOnBehalf: true, callerUserId: 'super-user' });
    });

    it('superuser who owns a business can still act for another one', async () => {
      superusers.add('owner-user');
      await expect(svc.resolveBoostScope(owner, OTHER)).resolves.toMatchObject({ businessId: OTHER, isOnBehalf: true });
    });

    it('superuser passing a non-existent businessId -> 404', async () => {
      await expect(svc.resolveBoostScope(superNoBiz, MISSING)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('superuser passing a malformed businessId -> 400', async () => {
      await expect(svc.resolveBoostScope(superNoBiz, 'nope')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('treats a blank businessId as the caller own business', async () => {
      await expect(svc.resolveBoostScope(owner, '   ')).resolves.toMatchObject({ businessId: OWN, isOnBehalf: false });
      expect(rbac.getEffectiveAccess).not.toHaveBeenCalled();
      expect(await status(svc.resolveBoostScope(superNoBiz, '  '))).toBe(403);
    });
  });

  describe('resolveBoostBusinessForId', () => {
    it('owner on their own boost -> own business, no RBAC lookup', async () => {
      boostBusiness = OWN;
      await expect(svc.resolveBoostBusinessForId(owner, BOOST)).resolves.toBe(OWN);
      expect(rbac.getEffectiveAccess).not.toHaveBeenCalled();
    });

    it('owner on another business boost -> 403', async () => {
      await expect(svc.resolveBoostBusinessForId(owner, BOOST)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('user with no business on any boost -> 403', async () => {
      expect(await status(svc.resolveBoostBusinessForId(clientNoBiz, BOOST))).toBe(403);
    });

    it('superuser with no business on another business boost -> the boost business', async () => {
      await expect(svc.resolveBoostBusinessForId(superNoBiz, BOOST)).resolves.toBe(OTHER);
    });

    it('superuser on an unknown boost -> 404', async () => {
      boostBusiness = null;
      await expect(svc.resolveBoostBusinessForId(superNoBiz, BOOST)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('owner on an unknown boost -> own business (service answers 404 as before)', async () => {
      boostBusiness = null;
      await expect(svc.resolveBoostBusinessForId(owner, BOOST)).resolves.toBe(OWN);
    });
  });

  describe('getTarget', () => {
    it('returns the business and its active locations with flat and nested address fields', async () => {
      await expect(svc.getTarget(OTHER)).resolves.toEqual({
        id: OTHER,
        name: 'Blasong',
        // Primary is empty, so the default is the other location that has active items.
        default_location_id: 'l2',
        locations: [
          {
            id: LOC, name: 'Main', is_active: true, is_primary: true, location_type: 'store',
            active_inventory_count: 0, has_active_inventory: false,
            city: 'Yaoundé', latitude: 3.86, longitude: 11.52,
            address: { city: 'Yaoundé', state: 'Centre', country: 'CM', latitude: 3.86, longitude: 11.52 },
          },
          {
            id: 'l2', name: 'No address', is_active: true, is_primary: false, location_type: 'store',
            active_inventory_count: 4, has_active_inventory: true,
            city: null, latitude: null, longitude: null, address: null,
          },
        ],
      });
      const locCall = hasura.executeQuery.mock.calls.find(([q]) => q.includes('BoostTargetLocations'));
      expect(locCall[0]).toContain('business_id: { _eq: $businessId }');
      expect(locCall[0]).toContain('is_active: { _eq: true }');
    });

    it('unknown business -> 404', async () => {
      await expect(svc.getTarget(MISSING)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('drops unusable coordinates and keeps an explicit inactive flag', async () => {
      hasura.executeQuery.mockImplementation(async (q: string, v: { businessId: string }) => {
        if (q.includes('BoostTargetLocations')) {
          return {
            business_locations: [
              { id: LOC, name: 'Bad pin', is_active: false, is_primary: null, location_type: null, address: { city: 'Douala', state: null, country: 'CM', latitude: 'nope', longitude: '' } },
            ],
          };
        }
        if (q.includes('BoostTargetBusiness')) return { businesses_by_pk: { id: v.businessId, name: 'Blasong' } };
        return {};
      });
      const out = await svc.getTarget(OTHER);
      expect(out.locations).toEqual([
        {
          id: LOC, name: 'Bad pin', is_active: false, is_primary: false, location_type: null,
          active_inventory_count: 0, has_active_inventory: false,
          city: 'Douala', latitude: null, longitude: null,
          address: { city: 'Douala', state: null, country: 'CM', latitude: null, longitude: null },
        },
      ]);
    });
  });
});
