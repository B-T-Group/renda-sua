import { CommissionConfigService } from './commission-config.service';

describe('CommissionConfigService', () => {
  const makeService = (rows: any[], shouldThrow = false) => {
    const executeQuery = shouldThrow
      ? jest.fn().mockRejectedValue(new Error('DB down'))
      : jest.fn().mockResolvedValue({ application_configurations: rows });
    return {
      service: new CommissionConfigService({ executeQuery } as any),
      executeQuery,
    };
  };

  it('resolves country-specific item rate and global restaurant rate', async () => {
    const { service } = makeService([
      { config_key: 'item_commission_percentage', country_code: null, number_value: 12 },
      { config_key: 'item_commission_percentage', country_code: 'CM', number_value: 7 },
      { config_key: 'restaurant_commission_percentage', country_code: null, number_value: 5 },
    ]);

    expect(await service.getRatesForCountry('CM')).toEqual({
      itemPercent: 7,
      restaurantPercent: 5,
    });
    expect(await service.getRatesForCountry('CA')).toEqual({
      itemPercent: 12,
      restaurantPercent: 5,
    });
    expect(
      await service.getCommissionPercentForLocation({ countryCode: 'CA', isRestaurant: true })
    ).toBe(5);
    expect(
      await service.getCommissionPercentForLocation({ countryCode: 'CM', isRestaurant: false })
    ).toBe(7);
  });

  it('supports per-country restaurant commission override', async () => {
    const { service } = makeService([
      { config_key: 'restaurant_commission_percentage', country_code: null, number_value: 5 },
      { config_key: 'restaurant_commission_percentage', country_code: 'CA', number_value: 4 },
    ]);

    expect(await service.getRatesForCountry('CA')).toEqual({
      itemPercent: 12,
      restaurantPercent: 4,
    });
    expect(await service.getRatesForCountry('CM')).toEqual({
      itemPercent: 7,
      restaurantPercent: 5,
    });
  });

  it('caches config rows across calls until clearCache() is called', async () => {
    const { service, executeQuery } = makeService([
      { config_key: 'item_commission_percentage', country_code: 'CM', number_value: 7 },
    ]);

    await service.getRatesForCountry('CM');
    await service.getRatesForCountry('CA');
    expect(executeQuery).toHaveBeenCalledTimes(1);

    service.clearCache();
    await service.getRatesForCountry('CM');
    expect(executeQuery).toHaveBeenCalledTimes(2);
  });

  it('falls back to code defaults when DB query fails', async () => {
    const { service } = makeService([], true);

    expect(await service.getRatesForCountry('CM')).toEqual({
      itemPercent: 7,
      restaurantPercent: 5,
    });
    expect(await service.getRatesForCountry('CA')).toEqual({
      itemPercent: 12,
      restaurantPercent: 5,
    });
  });
});
