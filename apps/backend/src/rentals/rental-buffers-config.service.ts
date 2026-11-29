import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { normalizeFeeCountryCode } from '../orders/fee-percent.util';
import { isActivePersona } from '../users/persona.util';
import { RentalDefaultBufferHoursDto } from './dto/rental-buffer-hours.dto';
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

const BUSINESS_BUFFER_FIELDS = ['rental_pickup_window_hours', 'rental_return_buffer_hours'] as const;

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

  async getBusinessSettings(): Promise<RentalBufferSettings> {
    const business = await this.loadBusiness(await this.requireBusinessId());
    const byCountry = new Map<string, Promise<RentalBufferDefaults>>();
    const lookup = (country?: string | null) => {
      const key = normalizeFeeCountryCode(country) ?? '';
      if (!byCountry.has(key)) byCountry.set(key, this.defaultsFor(key || null));
      return byCountry.get(key) as Promise<RentalBufferDefaults>;
    };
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
