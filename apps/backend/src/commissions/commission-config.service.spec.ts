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

  it('does not cache a failed load, so the next call retries the DB', async () => {
    const executeQuery = jest
      .fn()
      .mockRejectedValueOnce(new Error('DB down'))
      .mockResolvedValueOnce({
        application_configurations: [
          { config_key: 'item_commission_percentage', country_code: 'CM', number_value: 9 },
        ],
      });
    const service = new CommissionConfigService({ executeQuery } as any);

    expect(await service.getRatesForCountry('CM')).toEqual({
      itemPercent: 7,
      restaurantPercent: 5,
    });
    expect(await service.getRatesForCountry('CM')).toEqual({
      itemPercent: 9,
      restaurantPercent: 5,
    });
    expect(executeQuery).toHaveBeenCalledTimes(2);
  });

  it('accepts 0% and 100%, and string rates from Hasura', async () => {
    const { service } = makeService([
      { config_key: 'item_commission_percentage', country_code: 'CM', number_value: '0' },
      { config_key: 'restaurant_commission_percentage', country_code: null, number_value: '100' },
    ]);

    expect(await service.getRatesForCountry('CM')).toEqual({
      itemPercent: 0,
      restaurantPercent: 100,
    });
  });

  it('ignores out-of-range or blank rates and falls through to the next source', async () => {
    const { service } = makeService([
      { config_key: 'item_commission_percentage', country_code: 'CM', number_value: 150 },
      { config_key: 'item_commission_percentage', country_code: null, number_value: -1 },
      { config_key: 'restaurant_commission_percentage', country_code: 'CA', number_value: '' },
      { config_key: 'restaurant_commission_percentage', country_code: null, number_value: 'nope' },
    ]);

    expect(await service.getRatesForCountry('CM')).toEqual({
      itemPercent: 7,
      restaurantPercent: 5,
    });
    expect(await service.getRatesForCountry('CA')).toEqual({
      itemPercent: 12,
      restaurantPercent: 5,
    });
  });

  it('normalizes country names and padded codes before matching a country row', async () => {
    const { service } = makeService([
      { config_key: 'item_commission_percentage', country_code: ' cm ', number_value: 8 },
      { config_key: 'restaurant_commission_percentage', country_code: null, number_value: 5 },
    ]);

    expect(await service.getRatesForCountry('Cameroon')).toEqual({
      itemPercent: 8,
      restaurantPercent: 5,
    });
    expect(await service.getRatesForCountry(' cm ')).toEqual({
      itemPercent: 8,
      restaurantPercent: 5,
    });
  });

  it('uses the item rate when isRestaurant is null or false', async () => {
    const { service } = makeService([
      { config_key: 'item_commission_percentage', country_code: 'CA', number_value: 12 },
      { config_key: 'restaurant_commission_percentage', country_code: null, number_value: 5 },
    ]);

    expect(
      await service.getCommissionPercentForLocation({ countryCode: 'CA', isRestaurant: null })
    ).toBe(12);
    expect(
      await service.getCommissionPercentForLocation({ countryCode: 'US', isRestaurant: false })
    ).toBe(12);
  });

  it('reloads config rows after the 60s cache TTL', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-20T10:00:00Z'));
    try {
      const { service, executeQuery } = makeService([
        { config_key: 'item_commission_percentage', country_code: 'CM', number_value: 7 },
      ]);

      await service.getRatesForCountry('CM');
      jest.setSystemTime(new Date('2026-12-20T10:00:59Z'));
      await service.getRatesForCountry('CM');
      expect(executeQuery).toHaveBeenCalledTimes(1);

      jest.setSystemTime(new Date('2026-12-20T10:01:01Z'));
      await service.getRatesForCountry('CM');
      expect(executeQuery).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
