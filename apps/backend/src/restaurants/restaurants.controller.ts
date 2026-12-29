import { Controller, Get, HttpException, HttpStatus, Optional, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { MerchantPresenceService } from '../merchant-presence/merchant-presence.service';
import type { StorePresenceFields } from '../merchant-presence/merchant-presence.util';
import { Public } from '../auth/public.decorator';
import { RestaurantMenu, RestaurantsPage, RestaurantsService } from './restaurants.service';

function parseCoordinate(value?: string): number | undefined {
  if (value === undefined || value === '') return undefined;
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Client Food section (2026-12-16): restaurants and their menus. Public like the store
 * directory. Prices are buyer prices only (business price + Rendasua commission).
 */
@ApiTags('Restaurants')
@Controller('restaurants')
export class RestaurantsController {
  constructor(
    private readonly restaurantsService: RestaurantsService,
    @Optional() private readonly presence?: MerchantPresenceService
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary:
      'Restaurants in the client market (locations marked as restaurants with visible dishes), paged',
  })
  @ApiQuery({ name: 'q', required: false, description: 'Restaurant name, cuisine or dish name' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Default 20, max 50' })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @ApiQuery({ name: 'country_code', required: false, type: String })
  @ApiQuery({ name: 'state', required: false, type: String })
  @ApiQuery({ name: 'origin_lat', required: false, type: Number })
  @ApiQuery({ name: 'origin_lng', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Restaurants with up to 4 preview dishes each' })
  async list(
    @Query('q') q?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('country_code') country_code?: string,
    @Query('state') state?: string,
    @Query('origin_lat') origin_lat?: string,
    @Query('origin_lng') origin_lng?: string
  ): Promise<{ success: true; data: RestaurantsPage }> {
    const data = await this.restaurantsService.listRestaurants({
      q,
      limit,
      offset,
      country_code,
      state,
      origin_lat: parseCoordinate(origin_lat),
      origin_lng: parseCoordinate(origin_lng),
    });
    return { success: true, data };
  }

  @Public()
  @Get(':locationId/menu')
  @ApiOperation({
    summary: 'Restaurant header and its dishes grouped into menu sections (dish subcategories)',
  })
  @ApiQuery({ name: 'origin_lat', required: false, type: Number })
  @ApiQuery({ name: 'origin_lng', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Restaurant menu' })
  @ApiResponse({ status: 404, description: 'Restaurant not found or has no dishes available' })
  async menu(
    @Param('locationId') locationId: string,
    @Query('origin_lat') origin_lat?: string,
    @Query('origin_lng') origin_lng?: string
  ): Promise<{
    success: true;
    data: Omit<RestaurantMenu, 'restaurant'> & {
      restaurant: RestaurantMenu['restaurant'] & Partial<StorePresenceFields>;
    };
  }> {
    const data = await this.restaurantsService.getMenu(locationId, {
      origin_lat: parseCoordinate(origin_lat),
      origin_lng: parseCoordinate(origin_lng),
    });
    if (!data) {
      throw new HttpException(
        { success: false, error: 'Restaurant not found' },
        HttpStatus.NOT_FOUND
      );
    }
    if (!this.presence) return { success: true, data };
    const fields = await this.presence.forStore({
      businessId: data.restaurant.business_id,
      locationId: data.restaurant.business_location_id,
      timezone: data.restaurant.timezone,
    });
    return {
      success: true,
      data: { ...data, restaurant: { ...data.restaurant, ...fields } },
    };
  }
}
