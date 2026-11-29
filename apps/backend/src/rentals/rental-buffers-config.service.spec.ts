import { HttpException } from '@nestjs/common';
import { RentalBuffersConfigService } from './rental-buffers-config.service';

const configRows = [
  { config_key: 'rentals_buffers_enabled', country_code: 'CM', boolean_value: true },
  { config_key: 'rental_pickup_window_hours', country_code: null, number_value: 2 },
  { config_key: 'rental_return_buffer_hours', country_code: 'CM', number_value: 3 },
  { config_key: 'rental_return_buffer_hours', country_code: null, number_value: 2 },
];

const business = {
  id: 'biz-1',
  rental_pickup_window_hours: 4,
  rental_return_buffer_hours: null,
  business_locations: [
    { id: 'loc-1', name: 'Main', is_primary: true, rental_pickup_window_hours: null, rental_return_buffer_hours: 0, address: { country: 'Cameroon' } },
    { id: 'loc-2', name: 'Annex', is_primary: false, rental_pickup_window_hours: 6, rental_return_buffer_hours: null, address: { country: 'CM' } },
  ],
};

function setup(user: unknown = { user_type_id: 'business', active_persona: 'business', business: { id: 'biz-1' } }) {
  const hasuraSystem = {
    executeQuery: jest.fn(async (query: string, vars: { country?: string }) => {
      if (query.includes('RentalBufferConfig')) {
        return { application_configurations: configRows.filter((r) => !r.country_code || r.country_code === vars.country) };
      }
      return { businesses_by_pk: business };
    }),
    executeMutation: jest.fn().mockResolvedValue({ update_businesses_by_pk: { id: 'biz-1' } }),
  };
  const hasuraUser = { getUser: jest.fn().mockResolvedValue(user) };
  const service = new RentalBuffersConfigService(hasuraSystem as any, hasuraUser as any);
  return { service, hasuraSystem };
}

describe('RentalBuffersConfigService', () => {
  it('defaultsFor maps a country name to its code and reads country then global rows', async () => {
    const { service } = setup();
    await expect(service.defaultsFor('Cameroon')).resolves.toEqual({
      enabled: true,
      countryCode: 'CM',
      pickup: { hours: 2, source: 'default' },
      buffer: { hours: 3, source: 'country' },
    });
    await expect(service.defaultsFor(null)).resolves.toMatchObject({ enabled: false, countryCode: null });
  });

  it('resolves each location: location > business > country > global', async () => {
    const { service, hasuraSystem } = setup();
    const settings = await service.getBusinessSettings();
    expect(settings.enabled).toBe(true);
    expect(settings.business).toEqual({ rental_pickup_window_hours: 4, rental_return_buffer_hours: null });
    expect(settings.locations[0].effective).toMatchObject({
      pickup_window_hours: 4,
      pickup_window_source: 'business',
      return_buffer_hours: 0,
      return_buffer_source: 'location',
    });
    expect(settings.locations[1].effective).toMatchObject({
      pickup_window_hours: 6,
      pickup_window_source: 'location',
      return_buffer_hours: 3,
      return_buffer_source: 'country',
    });
    const configCalls = hasuraSystem.executeQuery.mock.calls.filter(([q]) => String(q).includes('RentalBufferConfig'));
    expect(configCalls).toHaveLength(1);
  });

  it('updates only the business fields sent and keeps null resets', async () => {
    const { service, hasuraSystem } = setup();
    await service.updateBusinessSettings({ rental_return_buffer_hours: null });
    expect(hasuraSystem.executeMutation).toHaveBeenCalledWith(expect.any(String), {
      id: 'biz-1',
      set: { rental_return_buffer_hours: null },
    });
  });

  it('skips the write when nothing was sent', async () => {
    const { service, hasuraSystem } = setup();
    await service.updateBusinessSettings({});
    expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
  });

  it('rejects users without a business persona', async () => {
    const { service } = setup({ user_type_id: 'client', business: null });
    await expect(service.getBusinessSettings()).rejects.toBeInstanceOf(HttpException);
  });
});
