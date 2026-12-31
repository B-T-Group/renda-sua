import { HttpException } from '@nestjs/common';
import { BusinessOnboardingService } from './business-onboarding.service';

function makeMocks() {
  const hasura = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const auth0 = {
    assignRolesToUser: jest.fn().mockResolvedValue(undefined),
  };
  const businessProvisioning = {
    runPostCommitEffects: jest.fn().mockResolvedValue(undefined),
    scheduleEnsureContract: jest.fn(),
  };
  const referralProvisioning = {
    resolveSignupReferral: jest.fn().mockResolvedValue(null),
    getBusinessInsertReferralFields: jest.fn().mockReturnValue({
      referred_by_agent_id: null,
      referred_by_business_id: null,
      referral_code_used: null,
      referred_at: null,
    }),
  };
  const catalogCache = {
    incrementGeneration: jest.fn().mockResolvedValue(undefined),
  };
  const service = new BusinessOnboardingService(
    hasura as any,
    auth0 as any,
    businessProvisioning as any,
    referralProvisioning as any,
    catalogCache as any
  );
  return {
    service,
    hasura,
    auth0,
    businessProvisioning,
    referralProvisioning,
    catalogCache,
  };
}

describe('BusinessOnboardingService', () => {
  it('returns nextStep=activities when business row exists with empty name and no activities', async () => {
    const { service, hasura } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      users_by_pk: {
        id: 'u1',
        country: 'CM',
        phone_number: null,
        business: {
          id: 'b1',
          name: '',
          signup_activities: null,
          lifecycle_status: 'draft',
          business_locations: [],
        },
      },
    });

    const status = await service.getStatus('u1');
    expect(status).toMatchObject({
      hasBusiness: true,
      businessId: 'b1',
      nextStep: 'activities',
      onboardingRequired: true,
      hasLocations: false,
      hasDualLocations: false,
    });
  });

  it('returns nextStep=name when activities saved but business name is empty', async () => {
    const { service, hasura } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      users_by_pk: {
        id: 'u1',
        country: 'CM',
        phone_number: null,
        business: {
          id: 'b1',
          name: '',
          signup_activities: ['store', 'restaurant'],
          lifecycle_status: 'draft',
          business_locations: [],
        },
      },
    });

    const status = await service.getStatus('u1');
    expect(status).toMatchObject({
      nextStep: 'name',
      onboardingRequired: true,
      hasDualLocations: true,
    });
  });

  it('returns nextStep=address when activities and business name are saved but no location exists', async () => {
    const { service, hasura } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      users_by_pk: {
        id: 'u1',
        country: 'CM',
        phone_number: null,
        business: {
          id: 'b1',
          name: 'Chez Maman',
          signup_activities: ['store', 'restaurant'],
          lifecycle_status: 'draft',
          business_locations: [],
        },
      },
    });

    const status = await service.getStatus('u1');
    expect(status).toMatchObject({
      nextStep: 'address',
      onboardingRequired: true,
      businessName: 'Chez Maman',
      hasDualLocations: true,
    });
  });

  it('does not force onboarding for legacy active named businesses with no locations (dashboard recovery card handles them)', async () => {
    const { service, hasura } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      users_by_pk: {
        id: 'u1',
        country: 'CM',
        phone_number: null,
        business: {
          id: 'b1',
          name: 'Legacy Shop',
          signup_activities: null,
          lifecycle_status: 'active',
          business_locations: [],
        },
      },
    });

    const status = await service.getStatus('u1');
    expect(status).toMatchObject({
      hasLocations: false,
      nextStep: 'address',
      onboardingRequired: false,
    });
  });

  it('saveName persists a single business name for both single and dual activities', async () => {
    const { service, hasura } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      users_by_pk: {
        id: 'u1',
        country: 'CM',
        phone_number: null,
        business: {
          id: 'b1',
          name: '',
          signup_activities: ['store', 'restaurant'],
          business_locations: [],
        },
      },
    });
    hasura.executeMutation.mockResolvedValueOnce({
      update_businesses_by_pk: { id: 'b1', name: 'Chez Maman' },
    });

    const res = await service.saveName('u1', { name: 'Chez Maman' });
    expect(res).toEqual({
      success: true,
      businessId: 'b1',
      businessName: 'Chez Maman',
      hasDualLocations: true,
    });
  });

  it('saveAddress creates 1 store location for store-only activity', async () => {
    const { service, hasura, businessProvisioning } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      users_by_pk: {
        id: 'u1',
        country: 'CM',
        phone_number: '+237600000000',
        business: {
          id: 'b1',
          name: 'Douala Electronics',
          signup_activities: ['store'],
          business_locations: [],
        },
      },
    });
    hasura.executeMutation.mockResolvedValueOnce({
      insert_business_locations: {
        returning: [
          {
            id: 'loc-1',
            name: 'Douala Electronics',
            address_id: 'addr-1',
            is_restaurant: false,
            is_primary: true,
            store_setup_completed: false,
            hours_confirmed: false,
            commission_pricing_mode: 'included_in_price',
            address: {
              id: 'addr-1',
              address_line_1: 'Rue 1',
              city: 'Douala',
              state: 'Littoral',
              postal_code: '',
              country: 'CM',
              latitude: 4.05,
              longitude: 9.76,
            },
          },
        ],
      },
    });

    const res = await service.saveAddress('u1', {
      country: 'CM',
      street: 'Rue 1',
      city: 'Douala',
      region: 'Littoral',
      latitude: 4.05,
      longitude: 9.76,
    });

    expect(res.alreadyCreated).toBe(false);
    expect(res.locations).toHaveLength(1);
    expect(res.locations[0]).toMatchObject({
      id: 'loc-1',
      name: 'Douala Electronics',
      isRestaurant: false,
      isPrimary: true,
    });
    expect(businessProvisioning.runPostCommitEffects).toHaveBeenCalledWith(
      expect.objectContaining({
        businessLocations: [
          expect.objectContaining({ id: 'loc-1', addressId: 'addr-1' }),
        ],
      })
    );
  });

  it('saveAddress creates 1 restaurant location for restaurant-only activity', async () => {
    const { service, hasura } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      users_by_pk: {
        id: 'u1',
        country: 'CM',
        phone_number: null,
        business: {
          id: 'b1',
          name: 'Chez Tantine',
          signup_activities: ['restaurant'],
          business_locations: [],
        },
      },
    });
    hasura.executeMutation.mockResolvedValueOnce({
      insert_business_locations: {
        returning: [
          {
            id: 'loc-r1',
            name: 'Chez Tantine',
            address_id: 'addr-r1',
            is_restaurant: true,
            is_primary: true,
            store_setup_completed: false,
            hours_confirmed: false,
            commission_pricing_mode: 'included_in_price',
            address: null,
          },
        ],
      },
    });

    const res = await service.saveAddress('u1', {
      country: 'CM',
      street: 'Rue 2',
      city: 'Douala',
      region: 'Littoral',
    });

    expect(res.locations).toHaveLength(1);
    expect(res.locations[0]).toMatchObject({
      name: 'Chez Tantine',
      isRestaurant: true,
      isPrimary: true,
    });
  });

  it('saveAddress creates 2 same-named locations (store + restaurant) with separate addresses for dual activity', async () => {
    const { service, hasura, businessProvisioning } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      users_by_pk: {
        id: 'u1',
        country: 'CM',
        phone_number: null,
        business: {
          id: 'b1',
          name: 'Chez Maman',
          signup_activities: ['store', 'restaurant'],
          business_locations: [],
        },
      },
    });
    hasura.executeMutation.mockResolvedValueOnce({
      insert_business_locations: {
        returning: [
          {
            id: 'loc-s',
            name: 'Chez Maman',
            address_id: 'addr-s',
            is_restaurant: false,
            is_primary: true,
            store_setup_completed: false,
            hours_confirmed: false,
            commission_pricing_mode: 'included_in_price',
            address: {
              id: 'addr-s',
              address_line_1: 'Avenue Kennedy',
              city: 'Yaounde',
              state: 'Centre',
              postal_code: '',
              country: 'CM',
              latitude: null,
              longitude: null,
            },
          },
          {
            id: 'loc-r',
            name: 'Chez Maman',
            address_id: 'addr-r',
            is_restaurant: true,
            is_primary: false,
            store_setup_completed: false,
            hours_confirmed: false,
            commission_pricing_mode: 'included_in_price',
            address: {
              id: 'addr-r',
              address_line_1: 'Avenue Kennedy',
              city: 'Yaounde',
              state: 'Centre',
              postal_code: '',
              country: 'CM',
              latitude: null,
              longitude: null,
            },
          },
        ],
      },
    });

    const res = await service.saveAddress('u1', {
      country: 'CM',
      street: 'Avenue Kennedy',
      city: 'Yaounde',
      region: 'Centre',
    });

    expect(res.locations).toHaveLength(2);
    expect(res.locations.map((l) => ({ name: l.name, isRestaurant: l.isRestaurant, isPrimary: l.isPrimary }))).toEqual([
      { name: 'Chez Maman', isRestaurant: false, isPrimary: true },
      { name: 'Chez Maman', isRestaurant: true, isPrimary: false },
    ]);
    const insertVars = hasura.executeMutation.mock.calls[0][1];
    expect(insertVars.objects).toHaveLength(2);
    expect(insertVars.objects[0].name).toBe('Chez Maman');
    expect(insertVars.objects[1].name).toBe('Chez Maman');
    expect(insertVars.objects[0].is_restaurant).toBe(false);
    expect(insertVars.objects[1].is_restaurant).toBe(true);
    expect(businessProvisioning.runPostCommitEffects).toHaveBeenCalledWith(
      expect.objectContaining({
        businessLocations: [
          expect.objectContaining({ id: 'loc-s', addressId: 'addr-s' }),
          expect.objectContaining({ id: 'loc-r', addressId: 'addr-r' }),
        ],
      })
    );
  });

  it('saveAddress is idempotent when locations already exist', async () => {
    const { service, hasura } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      users_by_pk: {
        id: 'u1',
        country: 'CM',
        phone_number: null,
        business: {
          id: 'b1',
          name: 'Existing Store',
          signup_activities: ['store'],
          business_locations: [
            {
              id: 'loc-existing',
              name: 'Existing Store',
              address_id: 'addr-1',
              is_restaurant: false,
              is_primary: true,
              store_setup_completed: false,
              hours_confirmed: false,
              commission_pricing_mode: 'included_in_price',
              address: null,
            },
          ],
        },
      },
    });

    const res = await service.saveAddress('u1', {
      country: 'CM',
      street: 'Rue 1',
      city: 'Douala',
      region: 'Littoral',
    });

    expect(res.alreadyCreated).toBe(true);
    expect(res.locations).toHaveLength(1);
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('saveAddress rejects incomplete address', async () => {
    const { service, hasura } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      users_by_pk: {
        id: 'u1',
        country: 'CM',
        phone_number: null,
        business: {
          id: 'b1',
          name: 'Test',
          signup_activities: ['store'],
          business_locations: [],
        },
      },
    });

    await expect(
      service.saveAddress('u1', {
        country: 'CM',
        street: '',
        city: 'Douala',
        region: 'Littoral',
      })
    ).rejects.toBeInstanceOf(HttpException);
  });
});
