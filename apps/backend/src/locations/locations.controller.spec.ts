import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import { CatalogCacheService } from '../catalog-cache/catalog-cache.service';
import {
  SUPPORTED_COUNTRIES_CACHE_KEY,
  SUPPORTED_COUNTRIES_TTL_SECONDS,
} from '../catalog-cache/catalog-cache-keys';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import {
  HASURA_UNAVAILABLE_MESSAGE,
  hasuraUnavailableResponse,
} from '../hasura/hasura-request.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { CountryOnboardingService } from './country-onboarding.service';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';

function hasuraUnavailableException(): HttpException {
  return new HttpException(
    hasuraUnavailableResponse(),
    HttpStatus.SERVICE_UNAVAILABLE
  );
}

async function expectHttpException(
  action: () => Promise<unknown>,
  status: number,
  response: object
): Promise<void> {
  try {
    await action();
    fail('expected HttpException');
  } catch (error: any) {
    expect(error).toBeInstanceOf(HttpException);
    expect(error.getStatus()).toBe(status);
    expect(error.getResponse()).toEqual(response);
  }
}

describe('LocationsController', () => {
  let controller: LocationsController;
  let hasuraService: { executeQuery: jest.Mock };
  let catalogCacheService: { getOrCompute: jest.Mock };
  let loggerErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    hasuraService = { executeQuery: jest.fn() };
    catalogCacheService = {
      getOrCompute: jest.fn(async (_key: string, compute: () => Promise<unknown>) =>
        compute()
      ),
    };
    controller = new LocationsController(
      hasuraService as unknown as HasuraSystemService,
      { getUser: jest.fn(), getUserId: jest.fn() } as unknown as HasuraUserService,
      catalogCacheService as unknown as CatalogCacheService,
      {
        getFastDeliveryConfig: jest.fn(),
        isFastDeliveryEnabled: jest.fn(),
      } as unknown as DeliveryConfigService,
      {
        upsertMyAgentLocation: jest.fn(),
        getLatestAgentLocation: jest.fn(),
      } as unknown as LocationsService,
      {
        getConfigMap: jest.fn().mockResolvedValue(
          new Map([
            [
              'CA',
              {
                countryCode: 'CA',
                signupEnabled: true,
                postalCodeRequired: true,
                verificationFlow: 'stripe_connect',
                defaultCurrency: 'CAD',
              },
            ],
            [
              'CM',
              {
                countryCode: 'CM',
                signupEnabled: true,
                postalCodeRequired: false,
                verificationFlow: 'national_id',
                defaultCurrency: 'XAF',
              },
            ],
          ])
        ),
      } as unknown as CountryOnboardingService
    );
  });

  afterEach(() => {
    loggerErrorSpy.mockRestore();
  });

  describe('getPublicSupportedCountries', () => {
    it('dedupes multi-state countries and attaches active payment methods', async () => {
      hasuraService.executeQuery
        .mockResolvedValueOnce({
          supported_country_states: [
            {
              country_code: 'CA',
              country_name: 'Canada',
              currency_code: 'CAD',
              service_status: 'coming_soon',
              delivery_enabled: false,
            },
            {
              country_code: 'CA',
              country_name: 'Canada',
              currency_code: 'CAD',
              service_status: 'coming_soon',
              delivery_enabled: true,
            },
            {
              country_code: 'CM',
              country_name: 'Cameroon',
              currency_code: 'XAF',
              service_status: 'active',
              delivery_enabled: true,
            },
          ],
        })
        .mockResolvedValueOnce({
          supported_payment_systems: [
            { name: 'MTN MoMo', country: 'CM' },
            { name: 'Orange Money', country: 'CM' },
            { name: 'Interac', country: 'CA' },
          ],
        });

      const result = await controller.getPublicSupportedCountries();

      expect(result).toEqual({
        success: true,
        countries: [
          {
            code: 'CA',
            name: 'Canada',
            currencyCode: 'CAD',
            serviceStatus: 'coming_soon',
            deliveryEnabled: true,
            supportedPaymentMethods: ['Interac'],
            signupEnabled: true,
            postalCodeRequired: true,
            verificationFlow: 'stripe_connect',
          },
          {
            code: 'CM',
            name: 'Cameroon',
            currencyCode: 'XAF',
            serviceStatus: 'active',
            deliveryEnabled: true,
            supportedPaymentMethods: ['MTN MoMo', 'Orange Money'],
            signupEnabled: true,
            postalCodeRequired: false,
            verificationFlow: 'national_id',
          },
        ],
      });
      expect(hasuraService.executeQuery).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining('GetSupportedCountriesPublic')
      );
      expect(hasuraService.executeQuery).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('active: { _eq: true }')
      );
      expect(catalogCacheService.getOrCompute).toHaveBeenCalledWith(
        SUPPORTED_COUNTRIES_CACHE_KEY,
        expect.any(Function),
        { ttlSeconds: SUPPORTED_COUNTRIES_TTL_SECONDS }
      );
    });

    it('caches supported countries for at most 5 minutes', () => {
      // supported_payment_systems is edited out-of-band; a flag flip must show up quickly.
      expect(SUPPORTED_COUNTRIES_TTL_SECONDS).toBeLessThanOrEqual(300);
    });

    it('returns a stable 500 payload when Hasura country lookup fails', async () => {
      hasuraService.executeQuery.mockRejectedValueOnce(new Error('hasura down'));

      await expectHttpException(
        () => controller.getPublicSupportedCountries(),
        HttpStatus.INTERNAL_SERVER_ERROR,
        {
          success: false,
          error: 'Failed to fetch supported countries',
          message: 'Failed to fetch supported countries',
        }
      );
    });

    it('rethrows a remapped Hasura 503 instead of wrapping it as 500', async () => {
      const unavailable = hasuraUnavailableException();
      hasuraService.executeQuery.mockRejectedValueOnce(unavailable);

      await expectHttpException(
        () => controller.getPublicSupportedCountries(),
        HttpStatus.SERVICE_UNAVAILABLE,
        hasuraUnavailableResponse()
      );
      expect(unavailable.message).toBe(HASURA_UNAVAILABLE_MESSAGE);
    });
  });

  describe('getMarketStates', () => {
    it('returns inventory state counts by default', async () => {
      hasuraService.executeQuery.mockResolvedValueOnce({
        business_inventory_aggregate: { aggregate: { count: 3 } },
        business_inventory: [
          { business_location: { address: { state: 'Littoral' } } },
          { business_location: { address: { state: 'Littoral' } } },
          { business_location: { address: { state: 'Centre' } } },
        ],
      });

      const result = await controller.getMarketStates('CM');

      expect(result.success).toBe(true);
      expect(result.totalItemCount).toBe(3);
      expect(result.states).toEqual([
        { state: 'Littoral', itemCount: 2 },
        { state: 'Centre', itemCount: 1 },
      ]);
    });

    it('returns rental state counts when catalog=rentals', async () => {
      hasuraService.executeQuery.mockResolvedValueOnce({
        rental_location_listings_aggregate: { aggregate: { count: 2 } },
        rental_location_listings: [
          { business_location: { address: { state: 'Littoral' } } },
          { business_location: { address: { state: 'Littoral' } } },
        ],
      });

      const result = await controller.getMarketStates('CM', 'rentals');

      expect(result.success).toBe(true);
      expect(result.totalItemCount).toBe(2);
      expect(result.states).toEqual([{ state: 'Littoral', itemCount: 2 }]);
      const query = String(hasuraService.executeQuery.mock.calls[0][0]);
      expect(query).toContain('GetMarketStateRentalCounts');
      expect(query).toContain('moderation_status: { _eq: "approved" }');
      expect(query).toContain('deleted_at: { _is_null: true }');
      expect(query).not.toContain('export_available');
    });

    it('keeps shop and rental counts separate for catalog=all', async () => {
      hasuraService.executeQuery
        .mockResolvedValueOnce({
          business_inventory_aggregate: { aggregate: { count: 10 } },
          business_inventory: [
            { business_location: { address: { state: 'Littoral' } } },
            { business_location: { address: { state: 'Littoral' } } },
            { business_location: { address: { state: 'Littoral' } } },
            { business_location: { address: { state: 'Centre' } } },
            { business_location: { address: { state: null } } },
            { business_location: { address: { state: '' } } },
          ],
        })
        .mockResolvedValueOnce({
          rental_location_listings_aggregate: { aggregate: { count: 9 } },
          rental_location_listings: [
            { business_location: { address: { state: 'Estuaire' } } },
            { business_location: { address: { state: 'Estuaire' } } },
            { business_location: { address: { state: 'Estuaire' } } },
            { business_location: { address: { state: 'Estuaire' } } },
            { business_location: { address: { state: 'Estuaire' } } },
            { business_location: { address: { state: 'Centre' } } },
            { business_location: { address: { state: null } } },
          ],
        });

      const result = await controller.getMarketStates('CM', 'all');

      expect(hasuraService.executeQuery).toHaveBeenCalledTimes(2);
      const shopQuery = String(hasuraService.executeQuery.mock.calls[0][0]);
      const rentalQuery = String(hasuraService.executeQuery.mock.calls[1][0]);
      expect(shopQuery).toContain('GetMarketStateItemCounts');
      expect(shopQuery).toContain('export_available: { _eq: false }');
      expect(shopQuery).toContain('is_storefront_visible: { _eq: true }');
      expect(rentalQuery).toContain('GetMarketStateRentalCounts');
      expect(rentalQuery).not.toContain('export_available');
      expect(result).toEqual({
        success: true,
        states: [
          { state: 'Estuaire', inventoryCount: 0, rentalCount: 5 },
          { state: 'Littoral', inventoryCount: 3, rentalCount: 0 },
          { state: 'Centre', inventoryCount: 1, rentalCount: 1 },
        ],
        totalItemCount: 10,
        totalRentalCount: 9,
      });
      expect(result.states.some((row) => 'itemCount' in row)).toBe(false);
    });

    it('uses the shop query for an unknown catalog', async () => {
      hasuraService.executeQuery.mockResolvedValueOnce({
        business_inventory_aggregate: { aggregate: { count: 1 } },
        business_inventory: [
          { business_location: { address: { state: 'Littoral' } } },
        ],
      });

      const result = await controller.getMarketStates('CM', 'ALL');

      expect(hasuraService.executeQuery).toHaveBeenCalledTimes(1);
      expect(String(hasuraService.executeQuery.mock.calls[0][0])).toContain(
        'GetMarketStateItemCounts'
      );
      expect(result.states).toEqual([{ state: 'Littoral', itemCount: 1 }]);
      expect(result.totalRentalCount).toBeUndefined();
    });

    it('fails catalog=all when the rental count query fails', async () => {
      hasuraService.executeQuery
        .mockResolvedValueOnce({
          business_inventory_aggregate: { aggregate: { count: 4 } },
          business_inventory: [
            { business_location: { address: { state: 'Littoral' } } },
          ],
        })
        .mockRejectedValueOnce(new Error('rentals down'));

      await expectHttpException(
        () => controller.getMarketStates('CM', 'all'),
        HttpStatus.INTERNAL_SERVER_ERROR,
        {
          success: false,
          error: 'Failed to fetch market states',
          message: 'Failed to fetch market states',
        }
      );
    });

    it('keeps a rental-count 503 instead of returning shop rows alone', async () => {
      hasuraService.executeQuery
        .mockResolvedValueOnce({
          business_inventory_aggregate: { aggregate: { count: 4 } },
          business_inventory: [],
        })
        .mockRejectedValueOnce(hasuraUnavailableException());

      await expectHttpException(
        () => controller.getMarketStates('CM', 'all'),
        HttpStatus.SERVICE_UNAVAILABLE,
        hasuraUnavailableResponse()
      );
    });

    it('rethrows a remapped Hasura 503 instead of wrapping it as 500', async () => {
      hasuraService.executeQuery.mockRejectedValueOnce(
        hasuraUnavailableException()
      );

      await expectHttpException(
        () => controller.getMarketStates('CM'),
        HttpStatus.SERVICE_UNAVAILABLE,
        hasuraUnavailableResponse()
      );
    });
  });

  describe('getSupportedCountries', () => {
    it('rethrows a remapped Hasura 503 instead of wrapping it as 500', async () => {
      hasuraService.executeQuery.mockRejectedValueOnce(
        hasuraUnavailableException()
      );

      await expectHttpException(
        () => controller.getSupportedCountries(),
        HttpStatus.SERVICE_UNAVAILABLE,
        hasuraUnavailableResponse()
      );
    });
  });
});
