import { HttpException } from '@nestjs/common';
import { BusinessItemsService } from './business-items.service';

describe('BusinessItemsService store setup checklist & publish gate', () => {
  const hasuraSystemService = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const catalogCache = {
    invalidateAll: jest.fn().mockResolvedValue(undefined),
  };

  let service: BusinessItemsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = Object.create(BusinessItemsService.prototype);
    (service as any).hasuraSystemService = hasuraSystemService;
    (service as any).catalogCache = catalogCache;
    (service as any).invalidateCatalogCache = jest.fn().mockResolvedValue(undefined);
  });

  it('blocks publishing when primary location has store_setup_completed = false', async () => {
    hasuraSystemService.executeQuery.mockResolvedValueOnce({
      businesses_by_pk: {
        id: 'biz-1',
        signup_activities: ['store', 'restaurant'],
        business_locations: [
          {
            id: 'loc-1',
            name: 'Maison Amina - Toronto',
            is_primary: true,
            is_restaurant: false,
            commission_pricing_mode: 'included_in_price',
            hours_confirmed: false,
            store_setup_completed: false,
            address: { country: 'CA' },
          },
        ],
      },
    });

    try {
      await service.assertStoreSetupCompleted('biz-1');
      fail('Expected STORE_SETUP_INCOMPLETE');
    } catch (err: any) {
      expect(err).toBeInstanceOf(HttpException);
      expect(err.getStatus()).toBe(400);
      expect(err.getResponse()).toMatchObject({
        code: 'STORE_SETUP_INCOMPLETE',
        locationId: 'loc-1',
        needsRestaurantChoice: true,
      });
    }
  });

  it('allows publishing when store_setup_completed is true', async () => {
    hasuraSystemService.executeQuery.mockResolvedValueOnce({
      businesses_by_pk: {
        id: 'biz-1',
        signup_activities: ['store'],
        business_locations: [
          {
            id: 'loc-1',
            name: 'Maison Amina - Toronto',
            is_primary: true,
            is_restaurant: false,
            commission_pricing_mode: 'included_in_price',
            hours_confirmed: true,
            store_setup_completed: true,
            address: { country: 'CA' },
          },
        ],
      },
    });

    await expect(service.assertStoreSetupCompleted('biz-1')).resolves.toBeUndefined();
  });

  it('requires restaurant choice on completeStoreSetup when activities are mixed', async () => {
    hasuraSystemService.executeQuery.mockResolvedValueOnce({
      businesses_by_pk: {
        id: 'biz-1',
        signup_activities: ['store', 'restaurant'],
        business_locations: [
          {
            id: 'loc-1',
            name: 'Mixed',
            is_primary: true,
            is_restaurant: false,
            commission_pricing_mode: 'included_in_price',
            hours_confirmed: false,
            store_setup_completed: false,
            address: { country: 'CA' },
          },
        ],
      },
    });

    await expect(
      service.completeStoreSetup('biz-1', 'loc-1', {
        commission_pricing_mode: 'included_in_price',
        operating_hours: {
          monday: { open: '08:00', close: '19:00', closed: false },
          tuesday: { open: '08:00', close: '19:00', closed: false },
          wednesday: { open: '08:00', close: '19:00', closed: false },
          thursday: { open: '08:00', close: '19:00', closed: false },
          friday: { open: '08:00', close: '19:00', closed: false },
          saturday: { open: '08:00', close: '19:00', closed: false },
          sunday: { open: '08:00', close: '19:00', closed: true },
        },
      })
    ).rejects.toThrow(HttpException);
  });

  it('marks store_setup_completed = true and hours_confirmed = true on valid completeStoreSetup', async () => {
    hasuraSystemService.executeQuery.mockResolvedValueOnce({
      businesses_by_pk: {
        id: 'biz-1',
        signup_activities: ['store'],
        business_locations: [
          {
            id: 'loc-1',
            name: 'Maison Amina',
            is_primary: true,
            is_restaurant: false,
            commission_pricing_mode: 'included_in_price',
            hours_confirmed: false,
            store_setup_completed: false,
            address: { country: 'CA' },
          },
        ],
      },
    });
    hasuraSystemService.executeMutation.mockResolvedValueOnce({
      update_business_locations_by_pk: {
        id: 'loc-1',
        store_setup_completed: true,
        is_restaurant: false,
        commission_pricing_mode: 'included_in_price',
        hours_confirmed: true,
      },
    });

    const out = await service.completeStoreSetup('biz-1', 'loc-1', {
      commission_pricing_mode: 'included_in_price',
      operating_hours: {
        monday: { open: '08:00', close: '19:00', closed: false },
        tuesday: { open: '08:00', close: '19:00', closed: false },
        wednesday: { open: '08:00', close: '19:00', closed: false },
        thursday: { open: '08:00', close: '19:00', closed: false },
        friday: { open: '08:00', close: '19:00', closed: false },
        saturday: { open: '08:00', close: '19:00', closed: false },
        sunday: { open: '08:00', close: '19:00', closed: true },
      },
    });

    expect(out.store_setup_completed).toBe(true);
    expect(out.hours_confirmed).toBe(true);
  });

  it('reports missingLocation when a business has no active locations', async () => {
    hasuraSystemService.executeQuery.mockResolvedValueOnce({
      businesses_by_pk: {
        id: 'biz-empty',
        signup_activities: ['store'],
        business_locations: [],
      },
    });

    const status = await service.getStoreSetupStatus('biz-empty');
    expect(status.hasLocations).toBe(false);
    expect(status.missingLocation).toBe(true);
    expect(status.completed).toBe(false);
  });

  it('uses each location own is_restaurant and supports copyToLocationIds for dual locations', async () => {
    hasuraSystemService.executeQuery.mockResolvedValueOnce({
      businesses_by_pk: {
        id: 'biz-dual',
        signup_activities: ['store', 'restaurant'],
        business_locations: [
          {
            id: 'loc-store',
            name: 'Amina Market',
            is_primary: true,
            is_restaurant: false,
            commission_pricing_mode: 'included_in_price',
            hours_confirmed: false,
            store_setup_completed: false,
            address: { address_line_1: '50 Rue Joss', city: 'Douala', country: 'CM' },
          },
          {
            id: 'loc-rest',
            name: 'Amina Grill',
            is_primary: false,
            is_restaurant: true,
            commission_pricing_mode: 'included_in_price',
            hours_confirmed: false,
            store_setup_completed: false,
            address: { address_line_1: '50 Rue Joss', city: 'Douala', country: 'CM' },
          },
        ],
      },
    });
    hasuraSystemService.executeMutation
      .mockResolvedValueOnce({
        update_business_locations_by_pk: {
          id: 'loc-rest',
          store_setup_completed: true,
          is_restaurant: true,
          commission_pricing_mode: 'included_in_price',
          hours_confirmed: true,
        },
      })
      .mockResolvedValueOnce({
        update_business_locations_by_pk: { id: 'loc-store' },
      });

    const out = await service.completeStoreSetup('biz-dual', 'loc-rest', {
      commission_pricing_mode: 'included_in_price',
      operating_hours: {
        monday: { open: '09:00', close: '21:00', closed: false },
        tuesday: { open: '09:00', close: '21:00', closed: false },
        wednesday: { open: '09:00', close: '21:00', closed: false },
        thursday: { open: '09:00', close: '21:00', closed: false },
        friday: { open: '09:00', close: '21:00', closed: false },
        saturday: { open: '09:00', close: '21:00', closed: false },
        sunday: { open: '09:00', close: '21:00', closed: true },
      },
      copyToLocationIds: ['loc-store'],
    });

    expect(out.is_restaurant).toBe(true);
    expect(out.copiedLocationIds).toEqual(['loc-store']);
    expect(hasuraSystemService.executeMutation).toHaveBeenCalledTimes(2);
    // Sibling copy should NOT overwrite is_restaurant
    expect(hasuraSystemService.executeMutation.mock.calls[1][1].data.is_restaurant).toBeUndefined();
  });
});
