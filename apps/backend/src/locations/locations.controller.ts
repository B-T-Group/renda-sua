import {
    Body,
    Controller,
    Get,
    HttpCode,
    HttpException,
    HttpStatus,
    Logger,
    Param,
    Post,
    Query,
    Req,
    UsePipes,
    ValidationPipe,
} from '@nestjs/common';
import {
    ApiBearerAuth,
    ApiBody,
    ApiOperation,
    ApiQuery,
    ApiResponse,
    ApiTags,
} from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../auth/public.decorator';
import {
    DeliveryConfigService,
    FastDeliveryConfig,
} from '../delivery-configs/delivery-configs.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { UpdateMyAgentLocationDto } from './dto/update-my-agent-location.dto';
import { CountryOnboardingService } from './country-onboarding.service';
import { SELLABLE_PARENT_STOCK_GQL } from '../item-variants/variant-inventory.service';
import { LocationsService } from './locations.service';
import { ReqContext } from '../auth/req-context.decorator';
import type { RequestContext } from '../auth/request-context';
import {
  SUPPORTED_COUNTRIES_CACHE_KEY,
  SUPPORTED_COUNTRIES_TTL_SECONDS,
} from '../catalog-cache/catalog-cache-keys';
import { CatalogCacheService } from '../catalog-cache/catalog-cache.service';

interface RequestWithUser extends Request {
  user?: { sub?: string; id?: string };
}

export interface SupportedLocation {
  id: string;
  countryCode: string;
  countryName: string;
  state: string | null;
  stateName: string;
  currencyCode: string;
  serviceStatus: 'active' | 'coming_soon' | 'suspended' | 'inactive';
  deliveryEnabled: boolean;
  fastDelivery: {
    enabled: boolean;
    fee: number;
    minHours: number;
    maxHours: number;
    operatingHours: {
      [key: string]: {
        start: string;
        end: string;
        enabled: boolean;
      };
    };
  };
  supportedPaymentMethods: string[];
  launchDate: string | null;
}

export interface LocationSupportCheck {
  supported: boolean;
  location: {
    country: {
      code: string;
      name: string;
      supported: boolean;
      serviceStatus: string;
    };
    state?: {
      code: string;
      name: string;
      supported: boolean;
      serviceStatus: string;
    };
    deliveryOptions: {
      standardDelivery: {
        enabled: boolean;
        estimatedTime: string;
      };
      fastDelivery: {
        enabled: boolean;
        estimatedTime: string;
        additionalFee: number;
        operatingHours: any;
      };
    };
    restrictions: {
      supportedPaymentMethods: string[];
    };
  };
}

@ApiTags('locations')
@Controller('locations')
export class LocationsController {
  private readonly logger = new Logger(LocationsController.name);

  constructor(
    private readonly hasuraService: HasuraSystemService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly catalogCacheService: CatalogCacheService,
    private readonly deliveryConfigService: DeliveryConfigService,
    private readonly locationsService: LocationsService,
    private readonly countryOnboardingService: CountryOnboardingService
  ) {}

  @Get('supported')
  @ApiOperation({
    summary: 'Get all supported delivery locations',
    description:
      'Returns list of countries and states where delivery service is available',
  })
  @ApiResponse({
    status: 200,
    description: 'Supported locations retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        locations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', example: 'uuid' },
              countryCode: { type: 'string', example: 'GA' },
              countryName: { type: 'string', example: 'Gabon' },
              stateCode: { type: 'string', example: 'Littoral' },
              stateName: { type: 'string', example: 'Littoral Province' },
              currencyCode: { type: 'string', example: 'XAF' },
              serviceStatus: { type: 'string', example: 'active' },
              deliveryEnabled: { type: 'boolean', example: true },
              fastDelivery: { type: 'object' },
              supportedPaymentMethods: {
                type: 'array',
                items: { type: 'string' },
              },
              launchDate: { type: 'string', example: '2024-01-01' },
            },
          },
        },
      },
    },
  })
  async getSupportedLocations(): Promise<{
    success: boolean;
    locations: SupportedLocation[];
  }> {
    try {
      const query = `
        query GetSupportedLocations {
          supported_country_states(
            where: { service_status: { _in: ["active", "coming_soon"] } }
            order_by: { country_code: asc, state_name: asc }
          ) {
            id
            country_code
            country_name
            state_name
            currency_code
            service_status
            delivery_enabled
            launch_date
          }
        }
      `;

      const response = await this.hasuraService.executeQuery(query);
      const locations = response.supported_country_states || [];
      const paymentMethodsByCountry =
        await this.getActivePaymentMethodsByCountry();

      // Get fast delivery configs for each unique country
      const countryCodes = [
        ...new Set(locations.map((loc: any) => loc.country_code as string)),
      ] as string[];
      const fastDeliveryConfigs = new Map<string, FastDeliveryConfig>();

      for (const countryCode of countryCodes) {
        try {
          const config = await this.deliveryConfigService.getFastDeliveryConfig(
            countryCode
          );
          fastDeliveryConfigs.set(countryCode, config);
        } catch (error) {
          // If config not found, use defaults
          fastDeliveryConfigs.set(countryCode, {
            enabled: false,
            baseFee: 0,
            sla: 0,
            serviceHours: {},
          });
        }
      }

      // Transform the data to match the interface
      const transformedLocations: SupportedLocation[] = locations.map(
        (loc: any) => {
          const fastDeliveryConfig = fastDeliveryConfigs.get(
            loc.country_code
          ) || {
            enabled: false,
            baseFee: 0,
            sla: 0,
            serviceHours: {},
          };

          return {
            id: loc.id,
            countryCode: loc.country_code,
            countryName: loc.country_name,
            state: loc.state_name,
            stateName: loc.state_name,
            currencyCode: loc.currency_code,
            serviceStatus: loc.service_status,
            deliveryEnabled: loc.delivery_enabled,
            fastDelivery: {
              enabled: fastDeliveryConfig.enabled,
              fee: fastDeliveryConfig.baseFee,
              minHours: 2,
              maxHours: fastDeliveryConfig.sla,
              operatingHours: fastDeliveryConfig.serviceHours,
            },
            supportedPaymentMethods:
              paymentMethodsByCountry.get(loc.country_code) || [],
            launchDate: loc.launch_date,
          };
        }
      );

      return {
        success: true,
        locations: transformedLocations,
      };
    } catch (error: any) {
      this.logger.error('Failed to fetch supported locations', error);
      throw new HttpException(
        {
          success: false,
          error: 'Failed to fetch supported locations',
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get('check-support')
  @ApiOperation({
    summary: 'Check if delivery is supported for a specific location',
    description:
      'Validates if delivery service is available for the given country and state',
  })
  @ApiQuery({
    name: 'countryCode',
    required: true,
    type: String,
    description: 'Country code (ISO 3166-1 alpha-2)',
    example: 'GA',
  })
  @ApiQuery({
    name: 'stateCode',
    required: false,
    type: String,
    description: 'State/province code',
    example: 'Littoral',
  })
  @ApiResponse({
    status: 200,
    description: 'Location support check completed',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        supported: { type: 'boolean', example: true },
        location: { type: 'object' },
      },
    },
  })
  async checkLocationSupport(
    @Query('countryCode') countryCode: string,
    @Query('stateCode') stateCode?: string
  ): Promise<{
    success: boolean;
    supported: boolean;
    location: LocationSupportCheck['location'];
  }> {
    try {
      if (!countryCode) {
        throw new HttpException(
          'Country code is required',
          HttpStatus.BAD_REQUEST
        );
      }

      // Build the query based on whether stateCode is provided
      let query: string;
      let variables: any;

      if (stateCode) {
        query = `
          query CheckLocationSupport($country_code: bpchar!, $state: String!) {
            supported_country_states(
              where: { 
                country_code: { _eq: $country_code },
                state_name: { _eq: $state }
              }
            ) {
              id
              country_code
              country_name
              state_name
              currency_code
              service_status
              delivery_enabled
              fast_delivery
            }
          }
        `;
        variables = { country_code: countryCode, state: stateCode };
      } else {
        query = `
          query CheckCountrySupport($country_code: bpchar!) {
            supported_country_states(
              where: { country_code: { _eq: $country_code } }
              limit: 1
            ) {
              id
              country_code
              country_name
              state_name
              currency_code
              service_status
              delivery_enabled
              fast_delivery
            }
          }
        `;
        variables = { country_code: countryCode };
      }

      const response = await this.hasuraService.executeQuery(query, variables);
      const locations = response.supported_country_states || [];

      if (locations.length === 0) {
        return {
          success: true,
          supported: false,
          location: {
            country: {
              code: countryCode,
              name: countryCode,
              supported: false,
              serviceStatus: 'inactive',
            },
            deliveryOptions: {
              standardDelivery: {
                enabled: false,
                estimatedTime: 'Not available',
              },
              fastDelivery: {
                enabled: false,
                estimatedTime: 'Not available',
                additionalFee: 0,
                operatingHours: {},
              },
            },
            restrictions: {
              supportedPaymentMethods: [],
            },
          },
        };
      }

      const location = locations[0];
      const fastDelivery = location.fast_delivery || {
        enabled: false,
        fee: 0,
        minHours: 0,
        maxHours: 0,
        operatingHours: {},
      };

      const supported =
        location.service_status === 'active' && location.delivery_enabled;

      const supportedPaymentMethods =
        (await this.getActivePaymentMethodsByCountry()).get(
          location.country_code
        ) || [];

      return {
        success: true,
        supported,
        location: {
          country: {
            code: location.country_code,
            name: location.country_name,
            supported: location.service_status === 'active',
            serviceStatus: location.service_status,
          },
          ...(stateCode && {
            state: {
              code: location.state_name,
              name: location.state_name,
              supported: location.service_status === 'active',
              serviceStatus: location.service_status,
            },
          }),
          deliveryOptions: {
            standardDelivery: {
              enabled: location.delivery_enabled,
              estimatedTime: location.delivery_enabled
                ? '24-48 hours'
                : 'Not available',
            },
            fastDelivery: {
              enabled: fastDelivery.enabled,
              estimatedTime: fastDelivery.enabled
                ? `${fastDelivery.minHours}-${fastDelivery.maxHours} hours`
                : 'Not available',
              additionalFee: fastDelivery.fee || 0,
              operatingHours: fastDelivery.operatingHours || {},
            },
          },
          restrictions: {
            supportedPaymentMethods,
          },
        },
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      this.logger.error('Failed to check location support', error);
      throw new HttpException(
        {
          success: false,
          error: 'Failed to check location support',
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get('supported-countries')
  @Public()
  @ApiOperation({
    summary: 'Get supported countries (Public)',
    description:
      'Public endpoint returning countries where service is available, including the active payment methods sourced from supported_payment_systems. Used to restrict country-code pickers.',
  })
  @ApiResponse({
    status: 200,
    description: 'Supported countries retrieved successfully',
  })
  async getPublicSupportedCountries(): Promise<{
    success: boolean;
    countries: Array<{
      code: string;
      name: string;
      currencyCode: string;
      serviceStatus: string;
      deliveryEnabled: boolean;
      supportedPaymentMethods: string[];
      signupEnabled: boolean;
      postalCodeRequired: boolean;
      verificationFlow: string;
      dialCode?: string | null;
      defaultLanguage?: 'en' | 'fr';
      timezone?: string;
      currencyDecimals?: number;
      marketRegion?: 'africa' | 'other';
      paymentRail?: 'stripe' | 'mobile_money' | 'cash_only';
      launchStatus?: 'preview' | 'live' | 'paused';
      boostEnabled?: boolean;
      cashAtPickupEnabled?: boolean;
      maxCashOrderAmount?: number | null;
    }>;
  }> {
    try {
      return await this.catalogCacheService.getOrCompute(
        SUPPORTED_COUNTRIES_CACHE_KEY,
        async () => {
          const query = `
            query GetSupportedCountriesPublic {
              supported_country_states(
                where: { service_status: { _in: ["active", "coming_soon"] } }
                order_by: { country_code: asc }
              ) {
                country_code
                country_name
                currency_code
                service_status
                delivery_enabled
              }
            }
          `;

          const response = await this.hasuraService.executeQuery(query);
          const paymentMethodsByCountry =
            await this.getActivePaymentMethodsByCountry();
          const onboardingMap =
            await this.countryOnboardingService.getConfigMap();
          const countries = this.aggregateSupportedCountries(
            response.supported_country_states || [],
            paymentMethodsByCountry,
            onboardingMap
          );

          return { success: true, countries };
        },
        { ttlSeconds: SUPPORTED_COUNTRIES_TTL_SECONDS }
      );
    } catch (error: any) {
      this.rethrowOrLocationLookupFailure(
        error,
        'Failed to fetch supported countries (public)',
        'Failed to fetch supported countries'
      );
    }
  }

  @Get('market-states')
  @Public()
  @ApiOperation({
    summary: 'Get active states/regions for a country (Public)',
    description:
      'Returns distinct states that have at least one active inventory item for the given country, with item counts. Inventory counts use the same visibility rules as the Shop lane (approved, storefront-visible, in stock, not export-only), so the number matches what the lane lists. Used by the market picker to show only markets with available inventory.',
  })
  @ApiQuery({ name: 'countryCode', required: true, description: 'ISO-2 country code (e.g. CM, CA)' })
  @ApiQuery({
    name: 'catalog',
    required: false,
    enum: ['inventory', 'rentals', 'all'],
    description:
      'Which catalog to count: inventory (default), rentals, or all (returns inventoryCount + rentalCount per state)',
  })
  @ApiResponse({
    status: 200,
    description: 'States retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        states: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              state: { type: 'string', example: 'Littoral' },
              itemCount: { type: 'number', example: 12 },
            },
          },
        },
        totalItemCount: { type: 'number', example: 45 },
      },
    },
  })
  async getMarketStates(
    @Query('countryCode') countryCode: string,
    @Query('catalog') catalog?: string
  ): Promise<{
    success: boolean;
    states: Array<{
      state: string;
      itemCount?: number;
      rentalCount?: number;
      inventoryCount?: number;
    }>;
    totalItemCount: number;
    totalRentalCount?: number;
  }> {
    if (!countryCode) {
      throw new HttpException(
        { success: false, error: 'countryCode query param is required' },
        HttpStatus.BAD_REQUEST
      );
    }

    const mode =
      catalog === 'rentals' || catalog === 'all' ? catalog : 'inventory';

    try {
      if (mode === 'inventory') {
        return await this.fetchInventoryMarketStates(countryCode);
      }
      if (mode === 'rentals') {
        return await this.fetchRentalMarketStates(countryCode);
      }
      return await this.fetchCombinedMarketStates(countryCode);
    } catch (error: any) {
      this.rethrowOrLocationLookupFailure(
        error,
        'Failed to fetch market states',
        'Failed to fetch market states'
      );
    }
  }

  private async fetchInventoryMarketStates(countryCode: string): Promise<{
    success: boolean;
    states: Array<{ state: string; itemCount: number }>;
    totalItemCount: number;
  }> {
    const query = `
      query GetMarketStateItemCounts($countryCode: String!) {
        business_inventory_aggregate(
          where: {
            is_active: { _eq: true }
            item_variant_id: { _is_null: true }
            item: {
              moderation_status: { _eq: "approved" }
              export_available: { _eq: false }
            }
            ${SELLABLE_PARENT_STOCK_GQL}
            business_location: {
              is_active: { _eq: true }
              business: { is_storefront_visible: { _eq: true } }
              address: { country: { _eq: $countryCode } }
            }
          }
        ) {
          aggregate { count }
        }
        business_inventory(
          where: {
            is_active: { _eq: true }
            item_variant_id: { _is_null: true }
            item: {
              moderation_status: { _eq: "approved" }
              export_available: { _eq: false }
            }
            ${SELLABLE_PARENT_STOCK_GQL}
            business_location: {
              is_active: { _eq: true }
              business: { is_storefront_visible: { _eq: true } }
              address: { country: { _eq: $countryCode } }
            }
          }
          distinct_on: []
        ) {
          business_location {
            address {
              state
            }
          }
        }
      }
    `;

    const response = await this.hasuraService.executeQuery(query, { countryCode });
    const rows: Array<{ business_location: { address: { state: string } } }> =
      response.business_inventory || [];
    const totalItemCount: number =
      response.business_inventory_aggregate?.aggregate?.count ?? 0;

    const stateCounts = new Map<string, number>();
    for (const row of rows) {
      const state = row.business_location?.address?.state;
      if (state) {
        stateCounts.set(state, (stateCounts.get(state) ?? 0) + 1);
      }
    }

    const states = Array.from(stateCounts.entries())
      .map(([state, itemCount]) => ({ state, itemCount }))
      .sort((a, b) => b.itemCount - a.itemCount);

    return { success: true, states, totalItemCount };
  }

  private async fetchRentalMarketStates(countryCode: string): Promise<{
    success: boolean;
    states: Array<{ state: string; itemCount: number }>;
    totalItemCount: number;
    totalRentalCount: number;
  }> {
    const query = `
      query GetMarketStateRentalCounts($countryCode: String!) {
        rental_location_listings_aggregate(
          where: {
            is_active: { _eq: true }
            moderation_status: { _eq: "approved" }
            deleted_at: { _is_null: true }
            rental_item: {
              deleted_at: { _is_null: true }
              business: { is_storefront_visible: { _eq: true } }
            }
            business_location: {
              is_active: { _eq: true }
              address: { country: { _eq: $countryCode } }
            }
          }
        ) {
          aggregate { count }
        }
        rental_location_listings(
          where: {
            is_active: { _eq: true }
            moderation_status: { _eq: "approved" }
            deleted_at: { _is_null: true }
            rental_item: {
              deleted_at: { _is_null: true }
              business: { is_storefront_visible: { _eq: true } }
            }
            business_location: {
              is_active: { _eq: true }
              address: { country: { _eq: $countryCode } }
            }
          }
          limit: 5000
        ) {
          business_location {
            address {
              state
            }
          }
        }
      }
    `;

    const response = await this.hasuraService.executeQuery(query, { countryCode });
    const rows: Array<{ business_location: { address: { state: string } } }> =
      response.rental_location_listings || [];
    const totalRentalCount: number =
      response.rental_location_listings_aggregate?.aggregate?.count ?? 0;

    const stateCounts = new Map<string, number>();
    for (const row of rows) {
      const state = row.business_location?.address?.state;
      if (state) {
        stateCounts.set(state, (stateCounts.get(state) ?? 0) + 1);
      }
    }

    const states = Array.from(stateCounts.entries())
      .map(([state, itemCount]) => ({ state, itemCount }))
      .sort((a, b) => b.itemCount - a.itemCount);

    return {
      success: true,
      states,
      totalItemCount: totalRentalCount,
      totalRentalCount,
    };
  }

  private async fetchCombinedMarketStates(countryCode: string): Promise<{
    success: boolean;
    states: Array<{
      state: string;
      inventoryCount: number;
      rentalCount: number;
    }>;
    totalItemCount: number;
    totalRentalCount: number;
  }> {
    const [inventory, rentals] = await Promise.all([
      this.fetchInventoryMarketStates(countryCode),
      this.fetchRentalMarketStates(countryCode),
    ]);
    const merged = new Map<
      string,
      { inventoryCount: number; rentalCount: number }
    >();
    for (const row of inventory.states) {
      merged.set(row.state, {
        inventoryCount: row.itemCount,
        rentalCount: 0,
      });
    }
    for (const row of rentals.states) {
      const prev = merged.get(row.state) ?? {
        inventoryCount: 0,
        rentalCount: 0,
      };
      merged.set(row.state, {
        ...prev,
        rentalCount: row.itemCount,
      });
    }
    const states = Array.from(merged.entries())
      .map(([state, counts]) => ({ state, ...counts }))
      .sort(
        (a, b) =>
          b.inventoryCount +
          b.rentalCount -
          (a.inventoryCount + a.rentalCount)
      );
    return {
      success: true,
      states,
      totalItemCount: inventory.totalItemCount,
      totalRentalCount: rentals.totalRentalCount,
    };
  }

  private async getActivePaymentMethodsByCountry(): Promise<
    Map<string, string[]>
  > {
    const query = `
      query GetActivePaymentSystems {
        supported_payment_systems(where: { active: { _eq: true } }) {
          name
          country
        }
      }
    `;

    const response = await this.hasuraService.executeQuery(query);
    const systems = response.supported_payment_systems || [];
    const map = new Map<string, string[]>();

    for (const system of systems) {
      const list = map.get(system.country) || [];
      list.push(system.name);
      map.set(system.country, list);
    }

    return map;
  }

  private aggregateSupportedCountries(
    rows: any[],
    paymentMethodsByCountry: Map<string, string[]>,
    onboardingMap?: Map<
      string,
      {
        signupEnabled: boolean;
        postalCodeRequired: boolean;
        verificationFlow: string;
        defaultCurrency: string;
        dialCode?: string | null;
        defaultLanguage?: 'en' | 'fr';
        timezone?: string;
        currencyDecimals?: number;
        marketRegion?: 'africa' | 'other';
        paymentRail?: 'stripe' | 'mobile_money' | 'cash_only';
        launchStatus?: 'preview' | 'live' | 'paused';
        boostEnabled?: boolean;
        cashAtPickupEnabled?: boolean;
        maxCashOrderAmount?: number | null;
      }
    >
  ): Array<{
    code: string;
    name: string;
    currencyCode: string;
    serviceStatus: string;
    deliveryEnabled: boolean;
    supportedPaymentMethods: string[];
    signupEnabled: boolean;
    postalCodeRequired: boolean;
    verificationFlow: string;
    dialCode?: string | null;
    defaultLanguage?: 'en' | 'fr';
    timezone?: string;
    currencyDecimals?: number;
    marketRegion?: 'africa' | 'other';
    paymentRail?: 'stripe' | 'mobile_money' | 'cash_only';
    launchStatus?: 'preview' | 'live' | 'paused';
    boostEnabled?: boolean;
    cashAtPickupEnabled?: boolean;
    maxCashOrderAmount?: number | null;
  }> {
    const countryMap = new Map<string, any>();

    for (const row of rows) {
      const existing = countryMap.get(row.country_code);
      if (existing) {
        existing.deliveryEnabled =
          existing.deliveryEnabled || row.delivery_enabled;
        continue;
      }

      const code = String(row.country_code || '').trim().toUpperCase();
      const onboarding = onboardingMap?.get(code);
      countryMap.set(row.country_code, {
        code: row.country_code,
        name: row.country_name,
        currencyCode: row.currency_code,
        serviceStatus: row.service_status,
        deliveryEnabled: row.delivery_enabled,
        supportedPaymentMethods:
          paymentMethodsByCountry.get(row.country_code) || [],
        signupEnabled: onboarding?.signupEnabled ?? false,
        postalCodeRequired: onboarding?.postalCodeRequired ?? false,
        verificationFlow: onboarding?.verificationFlow ?? 'national_id',
        dialCode: onboarding?.dialCode ?? null,
        defaultLanguage: onboarding?.defaultLanguage ?? 'en',
        timezone: onboarding?.timezone ?? 'UTC',
        currencyDecimals: onboarding?.currencyDecimals ?? 2,
        marketRegion: onboarding?.marketRegion ?? 'other',
        paymentRail: onboarding?.paymentRail ?? 'cash_only',
        launchStatus: onboarding?.launchStatus ?? 'live',
        boostEnabled: onboarding?.boostEnabled ?? false,
        cashAtPickupEnabled: onboarding?.cashAtPickupEnabled ?? true,
        maxCashOrderAmount: onboarding?.maxCashOrderAmount ?? null,
      });
    }

    return Array.from(countryMap.values());
  }

  @Get('countries')
  @ApiOperation({
    summary: 'Get supported countries',
    description:
      'Returns list of countries where delivery service is available',
  })
  @ApiResponse({
    status: 200,
    description: 'Supported countries retrieved successfully',
  })
  async getSupportedCountries(): Promise<{
    success: boolean;
    countries: Array<{
      code: string;
      name: string;
      currencyCode: string;
      serviceStatus: string;
      deliveryEnabled: boolean;
      statesCount: number;
    }>;
  }> {
    try {
      const query = `
        query GetSupportedCountries {
          supported_country_states(
            where: { service_status: { _in: ["active", "coming_soon"] } }
            order_by: { country_code: asc }
          ) {
            country_code
            country_name
            currency_code
            service_status
            delivery_enabled
          }
        }
      `;

      const response = await this.hasuraService.executeQuery(query);
      const locations = response.supported_country_states || [];

      // Group by country and count states
      const countryMap = new Map();
      locations.forEach((loc: any) => {
        const key = loc.country_code;
        if (!countryMap.has(key)) {
          countryMap.set(key, {
            code: loc.country_code,
            name: loc.country_name,
            currencyCode: loc.currency_code,
            serviceStatus: loc.service_status,
            deliveryEnabled: loc.delivery_enabled,
            statesCount: 0,
          });
        }
        countryMap.get(key).statesCount++;
      });

      return {
        success: true,
        countries: Array.from(countryMap.values()),
      };
    } catch (error: any) {
      this.rethrowOrLocationLookupFailure(
        error,
        'Failed to fetch supported countries',
        'Failed to fetch supported countries'
      );
    }
  }

  @Get('states')
  @ApiOperation({
    summary: 'Get supported states for a country',
    description:
      'Returns list of states/regions where delivery is available in a specific country',
  })
  @ApiQuery({
    name: 'countryCode',
    required: true,
    type: String,
    description: 'Country code (ISO 3166-1 alpha-2)',
    example: 'GA',
  })
  @ApiResponse({
    status: 200,
    description: 'Supported states retrieved successfully',
  })
  async getSupportedStates(@Query('countryCode') countryCode: string): Promise<{
    success: boolean;
    states: Array<{
      code: string;
      name: string;
      serviceStatus: string;
      deliveryEnabled: boolean;
      fastDeliveryEnabled: boolean;
    }>;
  }> {
    try {
      if (!countryCode) {
        throw new HttpException(
          'Country code is required',
          HttpStatus.BAD_REQUEST
        );
      }

      const query = `
        query GetSupportedStates($country_code: bpchar!) {
          supported_country_states(
            where: { 
              country_code: { _eq: $country_code },
              service_status: { _in: ["active", "coming_soon"] }
            }
            order_by: { state_name: asc }
          ) {
            state_name
            service_status
            delivery_enabled
          }
        }
      `;

      const response = await this.hasuraService.executeQuery(query, {
        country_code: countryCode,
      });
      const locations = response.supported_country_states || [];

      const states = locations.map(async (loc: any) => {
        const fastDeliveryEnabled =
          await this.deliveryConfigService.isFastDeliveryEnabled(countryCode);

        return {
          code: loc.state_name,
          name: loc.state_name,
          serviceStatus: loc.service_status,
          deliveryEnabled: loc.delivery_enabled,
          fastDeliveryEnabled,
        };
      });

      const resolvedStates = await Promise.all(states);

      return {
        success: true,
        states: resolvedStates,
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      this.logger.error('Failed to fetch supported states', error);
      throw new HttpException(
        {
          success: false,
          error: 'Failed to fetch supported states',
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Post('agent/me')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Upsert current user agent location',
    description:
      'Resolves agent id from the authenticated user (JWT). Inserts or updates agent_locations for that agent.',
  })
  @ApiBody({ type: UpdateMyAgentLocationDto })
  @ApiResponse({
    status: 200,
    description: 'Location saved',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        location: {
          type: 'object',
          properties: {
            agentId: { type: 'string', format: 'uuid' },
            latitude: { type: 'number' },
            longitude: { type: 'number' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'User has no agent profile' })
  async updateMyAgentLocation(@ReqContext() ctx: RequestContext, @Body() body: UpdateMyAgentLocationDto) {
    this.ensureAuthenticatedForLocation(ctx);
    const user = await this.hasuraUserService.getUser(ctx);
    const agentId = this.requireAgentIdFromUser(user);
    const row = await this.locationsService.upsertMyAgentLocation(
      agentId,
      body.latitude,
      body.longitude
    );
    if (!row) {
      throw new HttpException(
        { success: false, error: 'Failed to save agent location' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    return this.successAgentLocationPayload(row);
  }

  @Get('orders/:orderId/agent-location')
  @ApiOperation({
    summary: 'Get agent location for an order (client only)',
    description:
      'Returns the latest location of the agent assigned to the order. Only the client of the order can call this, and only when order status is picked_up, in_transit, or out_for_delivery.',
  })
  @ApiResponse({
    status: 200,
    description: 'Agent location retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        location: {
          type: 'object',
          properties: {
            agentId: { type: 'string', format: 'uuid' },
            latitude: { type: 'number' },
            longitude: { type: 'number' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 403, description: 'Forbidden - not the order client' })
  @ApiResponse({ status: 404, description: 'Order not found or agent not assigned' })
  async getOrderAgentLocation(
    @ReqContext() ctx: RequestContext,
    @Param('orderId') orderId: string,
    @Req() request: RequestWithUser
  ): Promise<{
    success: boolean;
    location?: {
      agentId: string;
      latitude: number;
      longitude: number;
      updatedAt: string;
    };
    error?: string;
  }> {
    const requestUserId = this.hasuraUserService.getUserId(ctx);
    if (!requestUserId || requestUserId === 'anonymous') {
      throw new HttpException(
        { success: false, error: 'Unauthorized' },
        HttpStatus.UNAUTHORIZED
      );
    }

    const allowedStatuses = [
      'picked_up',
      'in_transit',
      'out_for_delivery',
    ];

    try {
      const orderQuery = `
        query GetOrderForAgentLocation($orderId: uuid!) {
          orders_by_pk(id: $orderId) {
            id
            current_status
            assigned_agent_id
            client {
              user_id
            }
          }
        }
      `;
      const orderResult = await this.hasuraService.executeQuery(orderQuery, {
        orderId,
      });
      const order = orderResult?.orders_by_pk as {
        id: string;
        current_status: string;
        assigned_agent_id: string | null;
        client?: { user_id: string };
      } | null;

      if (!order) {
        throw new HttpException(
          { success: false, error: 'Order not found' },
          HttpStatus.NOT_FOUND
        );
      }

      if (order.client?.user_id !== requestUserId) {
        throw new HttpException(
          { success: false, error: 'You can only view agent location for your own orders' },
          HttpStatus.FORBIDDEN
        );
      }

      if (!allowedStatuses.includes(order.current_status)) {
        throw new HttpException(
          {
            success: false,
            error: 'Agent location is only available when order is picked up, in transit, or out for delivery',
          },
          HttpStatus.BAD_REQUEST
        );
      }

      if (!order.assigned_agent_id) {
        throw new HttpException(
          { success: false, error: 'No agent assigned to this order' },
          HttpStatus.NOT_FOUND
        );
      }

      const location =
        await this.locationsService.getLatestAgentLocation(
          order.assigned_agent_id
        );

      if (!location) {
        return {
          success: true,
          location: undefined,
        };
      }

      return {
        success: true,
        location: {
          agentId: location.agentId,
          latitude: location.latitude,
          longitude: location.longitude,
          updatedAt: location.updatedAt,
        },
      };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        'Failed to get order agent location',
        error?.stack ?? error
      );
      throw new HttpException(
        { success: false, error: 'Failed to get agent location' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  private rethrowOrLocationLookupFailure(
    error: any,
    logMessage: string,
    clientError: string
  ): never {
    if (error instanceof HttpException) {
      throw error;
    }
    this.logger.error(logMessage, error);
    throw new HttpException(
      { success: false, error: clientError, message: clientError },
      HttpStatus.INTERNAL_SERVER_ERROR
    );
  }

  private ensureAuthenticatedForLocation(ctx: RequestContext): void {
    const userId = this.hasuraUserService.getUserId(ctx);
    if (!userId || userId === 'anonymous') {
      throw new HttpException(
        { success: false, error: 'Unauthorized' },
        HttpStatus.UNAUTHORIZED
      );
    }
  }

  private requireAgentIdFromUser(user: { agent?: { id?: string } }): string {
    const agentId = user.agent?.id;
    if (!agentId) {
      throw new HttpException(
        { success: false, error: 'No agent profile for this user' },
        HttpStatus.FORBIDDEN
      );
    }
    return agentId;
  }

  private successAgentLocationPayload(row: {
    agentId: string;
    latitude: number;
    longitude: number;
    updatedAt: string;
  }) {
    return {
      success: true as const,
      location: {
        agentId: row.agentId,
        latitude: row.latitude,
        longitude: row.longitude,
        updatedAt: row.updatedAt,
      },
    };
  }
}
