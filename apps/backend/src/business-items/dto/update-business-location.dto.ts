import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { RentalDefaultBufferHoursDto } from '../../rentals/dto/rental-buffer-hours.dto';
import {
  COMMISSION_PRICING_MODES,
  type CommissionPricingMode,
} from '../../order-pricing/order-pricing.util';

/** Matches the business_locations_cuisine_label_length DB check. */
export const CUISINE_LABEL_MAX_LENGTH = 60;

/** Fields only the business owner may change (not delegates or location managers). */
export const OWNER_ONLY_BUSINESS_LOCATION_FIELDS = [
  'pay_at_confirm',
  'is_restaurant',
  'allow_cash_at_pickup',
  'max_cash_order_amount',
  'cuisine_label',
  'commission_pricing_mode',
  'negotiation_enabled',
] as const;

export const BUSINESS_LOCATION_TYPES = [
  'store',
  'warehouse',
  'office',
  'pickup_point',
] as const;

/**
 * Allow-list of fields an owner may change via PATCH business-items/locations/:locationId.
 *
 * Deliberately absent (UAT S-9): id, business_id, address_id, commission fields and any other
 * column. The route is validated with `whitelist: true`, so unknown properties are stripped
 * before they can reach the admin-secret `business_locations_set_input` mutation;
 * `BusinessItemsService.updateBusinessLocation` enforces the same allow-list again.
 * Address changes go through the addresses API.
 */
export class UpdateBusinessLocationDto extends RentalDefaultBufferHoursDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  order_alert_phone?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  mobile_payment_phone_id?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional({ enum: BUSINESS_LOCATION_TYPES })
  @IsOptional()
  @IsIn(BUSINESS_LOCATION_TYPES)
  location_type?: (typeof BUSINESS_LOCATION_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_primary?: boolean;

  @ApiPropertyOptional({
    description:
      'When true, order payouts are sent automatically to this location phone when configured.',
  })
  @IsOptional()
  @IsBoolean()
  auto_withdraw_commissions?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Public URL for the location logo (S3 or external). Empty clears.',
  })
  @IsOptional()
  @IsString()
  logo_url?: string | null;

  @ApiPropertyOptional({
    description:
      'Owner-only. When true (and the server kill switch is on), clients pay AFTER the store confirms (MoMo pickup/delivery, ASAP). Default false.',
  })
  @IsOptional()
  @IsBoolean()
  pay_at_confirm?: boolean;

  @ApiPropertyOptional({
    description:
      'Owner-only. "This location is a restaurant": restaurants are listed in the client Food section (GET /restaurants).',
  })
  @IsOptional()
  @IsBoolean()
  is_restaurant?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: CUISINE_LABEL_MAX_LENGTH,
    description:
      'Owner-only. Short cuisine line under the restaurant name (trimmed, max 60 characters). Empty or null clears.',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || null : value
  )
  @IsOptional()
  @IsString()
  @MaxLength(CUISINE_LABEL_MAX_LENGTH)
  cuisine_label?: string | null;

  @ApiPropertyOptional({
    description:
      'Whether Cash at Pickup is accepted at this location in online-ready markets (default: true). Always on in cash-only markets.',
  })
  @IsOptional()
  @IsBoolean()
  allow_cash_at_pickup?: boolean;

  @ApiPropertyOptional({
    description:
      'Optional maximum Cash at Pickup order total in the location currency (null = no cap).',
    nullable: true,
  })
  @IsOptional()
  max_cash_order_amount?: number | null;

  @ApiPropertyOptional({
    enum: COMMISSION_PRICING_MODES,
    description:
      'Owner-only. How Rendasua item commission is priced for this location: included_in_price (default for new locations) or added_to_price.',
  })
  @IsOptional()
  @IsIn(COMMISSION_PRICING_MODES)
  commission_pricing_mode?: CommissionPricingMode;

  @ApiPropertyOptional({
    description:
      'When true (and price negotiation is enabled in this market), all non-restaurant items at this location are negotiable by default.',
  })
  @IsOptional()
  @IsBoolean()
  negotiation_enabled?: boolean;
}

/** Keys the service copies into business_locations_set_input (single source of truth). */
export const UPDATABLE_BUSINESS_LOCATION_FIELDS = [
  'name',
  'phone',
  'order_alert_phone',
  'mobile_payment_phone_id',
  'email',
  'location_type',
  'is_active',
  'is_primary',
  'auto_withdraw_commissions',
  'logo_url',
  'pay_at_confirm',
  'rental_pickup_window_hours',
  'rental_return_buffer_hours',
  'is_restaurant',
  'cuisine_label',
  'allow_cash_at_pickup',
  'max_cash_order_amount',
  'commission_pricing_mode',
  'negotiation_enabled',
] as const satisfies ReadonlyArray<keyof UpdateBusinessLocationDto>;
