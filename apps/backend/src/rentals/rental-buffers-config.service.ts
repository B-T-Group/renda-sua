import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { normalizeFeeCountryCode } from '../orders/fee-percent.util';
import { isActivePersona } from '../users/persona.util';
import { RentalDefaultBufferHoursDto } from './dto/rental-buffer-hours.dto';
import { BufferCapacityContext } from './rental-capacity';
import {
  configDefaultHours,
  pickBufferConfig,
  pickDefinedBufferFields,
  RENTAL_PICKUP_WINDOW_KEY,
  RENTAL_PICKUP_WINDOW_RANGE,
  RENTAL_RETURN_BUFFER_KEY,
  RENTAL_RETURN_BUFFER_RANGE,
  RentalBufferConfigRow,
  RentalBufferSource,
  RENTALS_BUFFERS_FLAG,
  resolveBufferHours,
  ResolvedHours,
} from './rental-buffers.policy';
import * as Q from './rental-buffers.queries';

export interface RentalBufferDefaults {
  enabled: boolean;
  countryCode: string | null;
  pickup: ResolvedHours;
  buffer: ResolvedHours;
}

export interface BufferColumns {
  rental_pickup_window_hours: number | null;
  rental_return_buffer_hours: number | null;
}

export interface ResolvedBufferPayload {
  pickup_window_hours: number;
  pickup_window_source: RentalBufferSource;
  return_buffer_hours: number;
  return_buffer_source: RentalBufferSource;
  country_code: string | null;
}

export interface RentalBufferLocationSettings extends BufferColumns {
  id: string;
  name: string;
  is_primary: boolean;
  effective: ResolvedBufferPayload;
}

export interface RentalBufferSettings {
  enabled: boolean;
  platform_defaults: ResolvedBufferPayload;
  business: BufferColumns;
  locations: RentalBufferLocationSettings[];
}

interface SettingsLocationRow extends BufferColumns {
  id: string;
  name: string;
  is_primary: boolean;
  address?: { country?: string | null } | null;
}

interface SettingsBusinessRow extends BufferColumns {
  id: string;
  business_locations: SettingsLocationRow[];
}

export interface ListingBufferContext extends BufferCapacityContext {
  pickupWindowHours: number;
  countryCode: string | null;
}

interface ListingContextRow {
  id: string;
  pickup_window_hours: number | null;
  return_buffer_hours: number | null;
  business_location?: (BufferColumns & {
    address?: { country?: string | null } | null;
    business?: BufferColumns | null;
  }) | null;
}

interface ListingContextRows {
  rental_location_listings: ListingContextRow[];
  rental_bookings: Array<{ rental_location_listing_id: string; units_booked?: number | null }>;
}

const BUSINESS_BUFFER_FIELDS = ['rental_pickup_window_hours', 'rental_return_buffer_hours'] as const;

function ongoingUnitsByListing(rows: ListingContextRows['rental_bookings']): Map<string, number> {
  const out = new Map<string, number>();
  for (const row of rows) {
    const units = Math.max(1, Number(row.units_booked) || 1);
    out.set(row.rental_location_listing_id, (out.get(row.rental_location_listing_id) ?? 0) + units);
  }
  return out;
}

function listingContext(row: ListingContextRow, defaults: RentalBufferDefaults, ongoingUnits: number): ListingBufferContext {
  const loc = row.business_location;
  const pickup = resolveBufferHours(
    { listing: row.pickup_window_hours, location: loc?.rental_pickup_window_hours, business: loc?.business?.rental_pickup_window_hours },
    defaults.pickup,
    RENTAL_PICKUP_WINDOW_RANGE
  );
  const buffer = resolveBufferHours(
    { listing: row.return_buffer_hours, location: loc?.rental_return_buffer_hours, business: loc?.business?.rental_return_buffer_hours },
    defaults.buffer,
    RENTAL_RETURN_BUFFER_RANGE
  );
  return {
    enabled: defaults.enabled,
    countryCode: defaults.countryCode,
    pickupWindowHours: pickup.hours,
    returnBufferHours: buffer.hours,
    ongoingUnits,
  };
}

/** Pickup window / return buffer flag and defaults (country row wins over global), plus business defaults. */
@Injectable()
export class RentalBuffersConfigService {
  constructor(
    private readonly hasuraSystem: HasuraSystemService,
    private readonly hasuraUser: HasuraUserService
  ) {}

  async defaultsFor(country: string | null | undefined): Promise<RentalBufferDefaults> {
    const countryCode = normalizeFeeCountryCode(country);
    const res = await this.hasuraSystem.executeQuery<{ application_configurations: RentalBufferConfigRow[] }>(
      Q.RENTAL_BUFFER_CONFIG_ROWS,
      { keys: [RENTALS_BUFFERS_FLAG, RENTAL_PICKUP_WINDOW_KEY, RENTAL_RETURN_BUFFER_KEY], country: countryCode ?? '' }
    );
    const rows = res.application_configurations ?? [];
    return {
      enabled: pickBufferConfig(rows, RENTALS_BUFFERS_FLAG, countryCode)?.boolean_value === true,
      countryCode,
      pickup: configDefaultHours(rows, RENTAL_PICKUP_WINDOW_KEY, countryCode, RENTAL_PICKUP_WINDOW_RANGE),
      buffer: configDefaultHours(rows, RENTAL_RETURN_BUFFER_KEY, countryCode, RENTAL_RETURN_BUFFER_RANGE),
    };
  }

  /** Flag, effective hours and ongoing units per listing (listing > location > business > country > global > 2). */
  async listingContexts(ids: string[]): Promise<Map<string, ListingBufferContext>> {
    const out = new Map<string, ListingBufferContext>();
    const unique = [...new Set(ids.filter(Boolean))];
    if (!unique.length) return out;
    const res = await this.hasuraSystem.executeQuery<ListingContextRows>(Q.LISTING_BUFFER_CONTEXT, { ids: unique });
    const ongoing = ongoingUnitsByListing(res.rental_bookings ?? []);
    const lookup = this.defaultsLookup();
    for (const row of res.rental_location_listings ?? []) {
      const defaults = await lookup(row.business_location?.address?.country);
      out.set(row.id, listingContext(row, defaults, ongoing.get(row.id) ?? 0));
    }
    return out;
  }

  async listingContext(id: string): Promise<ListingBufferContext | null> {
    return (await this.listingContexts([id])).get(id) ?? null;
  }

  async getBusinessSettings(): Promise<RentalBufferSettings> {
    const business = await this.loadBusiness(await this.requireBusinessId());
    const lookup = this.defaultsLookup();
    const defaults = await lookup(business.business_locations[0]?.address?.country);
    const locations = await Promise.all(
      business.business_locations.map(async (loc) =>
        this.locationSettings(loc, business, await lookup(loc.address?.country))
      )
    );
    return {
      enabled: defaults.enabled,
      platform_defaults: this.hoursPayload(defaults.pickup, defaults.buffer, defaults.countryCode),
      business: this.columns(business),
      locations,
    };
  }

  async updateBusinessSettings(dto: RentalDefaultBufferHoursDto): Promise<RentalBufferSettings> {
    const businessId = await this.requireBusinessId();
    const set = pickDefinedBufferFields(dto, BUSINESS_BUFFER_FIELDS);
    if (Object.keys(set).length) {
      await this.hasuraSystem.executeMutation(Q.UPDATE_BUSINESS_RENTAL_BUFFER_SETTINGS, { id: businessId, set });
    }
    return this.getBusinessSettings();
  }

  private defaultsLookup(): (country?: string | null) => Promise<RentalBufferDefaults> {
    const byCountry = new Map<string, Promise<RentalBufferDefaults>>();
    return (country) => {
      const key = normalizeFeeCountryCode(country) ?? '';
      if (!byCountry.has(key)) byCountry.set(key, this.defaultsFor(key || null));
      return byCountry.get(key) as Promise<RentalBufferDefaults>;
    };
  }

  private locationSettings(
    loc: SettingsLocationRow,
    business: SettingsBusinessRow,
    defaults: RentalBufferDefaults
  ): RentalBufferLocationSettings {
    const pickup = resolveBufferHours(
      { location: loc.rental_pickup_window_hours, business: business.rental_pickup_window_hours },
      defaults.pickup,
      RENTAL_PICKUP_WINDOW_RANGE
    );
    const buffer = resolveBufferHours(
      { location: loc.rental_return_buffer_hours, business: business.rental_return_buffer_hours },
      defaults.buffer,
      RENTAL_RETURN_BUFFER_RANGE
    );
    return {
      id: loc.id,
      name: loc.name,
      is_primary: loc.is_primary,
      ...this.columns(loc),
      effective: this.hoursPayload(pickup, buffer, defaults.countryCode),
    };
  }

  private hoursPayload(
    pickup: ResolvedHours,
    buffer: ResolvedHours,
    countryCode: string | null
  ): ResolvedBufferPayload {
    return {
      pickup_window_hours: pickup.hours,
      pickup_window_source: pickup.source,
      return_buffer_hours: buffer.hours,
      return_buffer_source: buffer.source,
      country_code: countryCode,
    };
  }

  private columns(row: BufferColumns): BufferColumns {
    return {
      rental_pickup_window_hours: row.rental_pickup_window_hours ?? null,
      rental_return_buffer_hours: row.rental_return_buffer_hours ?? null,
    };
  }

  private async loadBusiness(id: string): Promise<SettingsBusinessRow> {
    const res = await this.hasuraSystem.executeQuery<{ businesses_by_pk: SettingsBusinessRow | null }>(
      Q.GET_BUSINESS_RENTAL_BUFFER_SETTINGS,
      { id }
    );
    if (!res.businesses_by_pk) {
      throw new HttpException('Business not found', HttpStatus.NOT_FOUND);
    }
    return res.businesses_by_pk;
  }

  private async requireBusinessId(): Promise<string> {
    const user = await this.hasuraUser.getUser();
    if (!isActivePersona(user, 'business') || !user.business?.id) {
      throw new HttpException({ success: false, error: 'Business profile required' }, HttpStatus.FORBIDDEN);
    }
    return user.business.id;
  }
}
