import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { IS_PUBLIC_KEY } from '../auth/public.decorator';
import { SignupDraftStoreLocationDto } from '../auth/dto/signup-draft.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { GoogleDistanceController } from './google-distance.controller';
import { GoogleDistanceService } from './google-distance.service';

jest.mock('axios');
const mockedGet = axios.get as jest.Mock;

describe('Place details coordinates for public signup', () => {
  let service: GoogleDistanceService;
  let controller: GoogleDistanceController;

  beforeEach(() => {
    mockedGet.mockReset();
    service = new GoogleDistanceService(
      {
        get: (_key: string, fallback?: unknown) => fallback ?? 'test-key',
      } as unknown as ConfigService,
      {} as any
    );
    controller = new GoogleDistanceController(service, {} as any);
  });

  const details = (geometry?: unknown) => ({
    data: {
      status: 'OK',
      result: {
        formatted_address: '100 Queen Street West, Toronto, ON M5H 2N2, Canada',
        place_id: 'place-1',
        geometry,
        address_components: [
          { types: ['street_number'], long_name: '100', short_name: '100' },
          {
            types: ['route'],
            long_name: 'Queen Street West',
            short_name: 'Queen Street West',
          },
          { types: ['locality'], long_name: 'Toronto', short_name: 'Toronto' },
          {
            types: ['administrative_area_level_1'],
            long_name: 'Ontario',
            short_name: 'ON',
          },
          {
            types: ['postal_code'],
            long_name: 'M5H 2N2',
            short_name: 'M5H 2N2',
          },
          { types: ['country'], long_name: 'Canada', short_name: 'CA' },
        ],
      },
    },
  });

  it('returns address and coordinates from the same place details request', async () => {
    mockedGet.mockResolvedValue(
      details({ location: { lat: 43.6534, lng: -79.3839 } })
    );
    const res = await controller.placeDetails('place-1');
    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(mockedGet.mock.calls[0][1].params.fields).toContain('geometry');
    expect(res).toEqual({
      success: true,
      result: expect.objectContaining({
        address_line_1: '100 Queen Street West',
        city: 'Toronto',
        state: 'Ontario',
        postal_code: 'M5H 2N2',
        country_code: 'CA',
        latitude: 43.6534,
        longitude: -79.3839,
        place_id: 'place-1',
      }),
    });
  });

  it('omits missing or invalid coordinates', async () => {
    mockedGet.mockResolvedValueOnce(details());
    expect((await service.placeDetails('place-1')).latitude).toBeUndefined();
    mockedGet.mockResolvedValueOnce(
      details({ location: { lat: 100, lng: 0 } })
    );
    expect((await service.placeDetails('place-1')).latitude).toBeUndefined();
    mockedGet.mockResolvedValueOnce(details({ location: { lat: 0, lng: 0 } }));
    expect(await service.placeDetails('place-1')).toEqual(
      expect.objectContaining({ latitude: 0, longitude: 0 })
    );
  });

  it('keeps only address lookup endpoints public and rejects invalid input', async () => {
    const proto = GoogleDistanceController.prototype;
    for (const name of [
      'reverseGeocode',
      'placesAutocomplete',
      'placeDetails',
    ] as const) {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto[name])).toBe(true);
    }
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, proto.getDistanceMatrix)
    ).toBeUndefined();
    await expect(
      controller.placesAutocomplete('a'.repeat(256))
    ).rejects.toThrow();
    await expect(
      Promise.resolve().then(() => controller.placeDetails('a'.repeat(513)))
    ).rejects.toThrow();
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it('returns a generic error when place details fail', async () => {
    mockedGet.mockRejectedValue(new Error('upstream detail'));
    await expect(controller.placeDetails('place-1')).resolves.toEqual({
      success: false,
      error: 'Unable to resolve this address',
    });
  });

  it('validates draft coordinate ranges and allows a missing postal code', async () => {
    const check = (extra: object) =>
      validate(
        plainToInstance(SignupDraftStoreLocationDto, {
          street: 'Akwa',
          city: 'Douala',
          region: 'Littoral',
          ...extra,
        })
      );
    expect(await check({ latitude: 4.05, longitude: 9.7 })).toHaveLength(0);
    expect(await check({})).toHaveLength(0);
    expect(await check({ latitude: 91 })).not.toHaveLength(0);
    expect(await check({ longitude: -181 })).not.toHaveLength(0);
  });
});
