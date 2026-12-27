import { AddressesService } from './addresses.service';

describe('AddressesService.seedDefaultAddressForNewPersona (business location setup)', () => {
  const sourceAddress = {
    id: 'addr-src',
    address_line_1: '10 Rue Akwa',
    address_line_2: null,
    city: 'Douala',
    state: 'Littoral',
    postal_code: '',
    country: 'CM',
    is_primary: true,
    address_type: 'home',
    latitude: null,
    longitude: null,
    instructions: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };

  function makeService() {
    const hasuraSystemService = {
      countLinkedAddressesForUser: jest.fn().mockResolvedValue(1),
      executeMutation: jest
        .fn()
        .mockResolvedValueOnce({
          insert_addresses_one: { id: 'addr-new', city: 'Douala', country: 'CM' },
        })
        .mockResolvedValueOnce({
          insert_business_addresses_one: { id: 'ba-1' },
        })
        .mockResolvedValueOnce({
          insert_business_locations_one: { id: 'loc-1' },
        }),
      ensureAccountForBusinessLocation: jest.fn().mockResolvedValue(undefined),
    };
    const service = Object.create(
      AddressesService.prototype
    ) as AddressesService;
    (service as any).hasuraSystemService = hasuraSystemService;
    (service as any).getCurrencyFromCountry = jest.fn().mockResolvedValue('XAF');
    (service as any).ensurePersonalAccount = jest.fn().mockResolvedValue(undefined);
    return { service, hasuraSystemService };
  }

  it('persists is_restaurant, commission_pricing_mode, operating_hours, and hours_confirmed=true', async () => {
    const { service, hasuraSystemService } = makeService();
    const hours = {
      monday: { closed: false, open: '09:00', close: '21:00' },
      sunday: { closed: true },
    };

    const locId = await service.seedDefaultAddressForNewPersona(
      'user-1',
      'biz-1',
      'business',
      sourceAddress as any,
      'Chez Amina',
      {
        is_restaurant: true,
        commission_pricing_mode: 'included_in_price',
        operating_hours: hours,
        hours_confirmed: true,
      }
    );

    expect(locId).toBe('loc-1');
    const [mutation, vars] = hasuraSystemService.executeMutation.mock.calls[2];
    expect(mutation).toContain('is_restaurant: $isRestaurant');
    expect(mutation).toContain(
      'commission_pricing_mode: $commissionPricingMode'
    );
    expect(mutation).toContain('operating_hours: $operatingHours');
    expect(mutation).toContain('hours_confirmed: $hoursConfirmed');
    expect(vars).toMatchObject({
      businessId: 'biz-1',
      addressId: 'addr-new',
      isRestaurant: true,
      commissionPricingMode: 'included_in_price',
      operatingHours: hours,
      hoursConfirmed: true,
    });
  });

  it('omits optional setup columns when locationSetup is omitted', async () => {
    const { service, hasuraSystemService } = makeService();

    const locId = await service.seedDefaultAddressForNewPersona(
      'user-1',
      'biz-1',
      'business',
      sourceAddress as any,
      'Shop'
    );

    expect(locId).toBe('loc-1');
    const [mutation, vars] = hasuraSystemService.executeMutation.mock.calls[2];
    expect(mutation).not.toContain('is_restaurant');
    expect(mutation).not.toContain('commission_pricing_mode');
    expect(mutation).not.toContain('operating_hours');
    expect(mutation).not.toContain('hours_confirmed');
    expect(vars.isRestaurant).toBeUndefined();
    expect(vars.commissionPricingMode).toBeUndefined();
    expect(vars.operatingHours).toBeUndefined();
    expect(vars.hoursConfirmed).toBeUndefined();
  });
});
