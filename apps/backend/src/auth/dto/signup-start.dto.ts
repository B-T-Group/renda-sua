import { normalizeSignupLanguage } from '../signup-language.util';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  normalizeBusinessActivities,
} from '../business-activities.util';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  Validate,
  ValidateIf,
  ValidateNested,
  type ValidationArguments,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import {
  type OperatingHours,
  parseAndValidateOperatingHours,
} from '../../common/operating-hours.util';
import {
  COMMISSION_PRICING_MODES,
  type CommissionPricingMode,
} from '../../order-pricing/order-pricing.util';

@ValidatorConstraint({ name: 'isValidOperatingHours', async: false })
class IsValidOperatingHoursConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    const obj = args?.object as { is_restaurant?: unknown } | undefined;
    return parseAndValidateOperatingHours(value, {
      requireOpenDay: obj?.is_restaurant === true,
    }).ok;
  }

  defaultMessage(args: ValidationArguments): string {
    const obj = args?.object as { is_restaurant?: unknown } | undefined;
    const res = parseAndValidateOperatingHours(args.value, {
      requireOpenDay: obj?.is_restaurant === true,
    });
    return res.ok ? 'operating_hours is invalid' : res.error;
  }
}

export const PERSONA_IDS = ['client', 'agent', 'business'] as const;
const MAIN_INTERESTS = ['sell_items', 'rent_items', 'both'] as const;
const AGENT_FOCUSES = ['delivery', 'commercial', 'both'] as const;

class SignupStartProfileDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vehicle_type_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ enum: MAIN_INTERESTS })
  @IsOptional()
  @IsIn(MAIN_INTERESTS)
  main_interest?: 'sell_items' | 'rent_items' | 'both';

  @ApiPropertyOptional({ enum: AGENT_FOCUSES })
  @IsOptional()
  @IsIn(AGENT_FOCUSES)
  agent_focus?: 'delivery' | 'commercial' | 'both';

  @ApiPropertyOptional({
    enum: ['store', 'restaurant', 'rentals'],
    isArray: true,
    description:
      'Business activities chosen before signup (store, restaurant, rentals). Saved in businesses.signup_activities.',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null
      ? undefined
      : normalizeBusinessActivities(value) ?? []
  )
  @IsArray()
  @IsIn(['store', 'restaurant', 'rentals'], { each: true })
  signup_activities?: string[];
}

/** @deprecated Prefer `country` + `store_location`. Kept for mobile / in-flight clients. */
class SignupStartAddressDto {
  @ApiProperty()
  @IsString()
  @MinLength(0)
  address_line_1!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(2)
  country!: string;

  @ApiProperty()
  @IsString()
  city!: string;

  @ApiProperty()
  @IsString()
  state!: string;

  @ApiPropertyOptional({ description: 'GPS latitude from device auto-detect' })
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional({ description: 'GPS longitude from device auto-detect' })
  @IsOptional()
  @IsNumber()
  longitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  postal_code?: string;
}

class SignupStoreLocationDto {
  @ApiProperty({ description: 'Street address for the first business location' })
  @IsString()
  @MinLength(1)
  street!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  city!: string;

  @ApiProperty({ description: 'Province / region / state' })
  @IsString()
  @MinLength(1)
  region!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  postal_code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  longitude?: number;

  @ApiPropertyOptional({
    description:
      'When true, the first business location is created as a restaurant',
  })
  @IsOptional()
  @IsBoolean()
  is_restaurant?: boolean;

  @ApiPropertyOptional({
    enum: COMMISSION_PRICING_MODES,
    description:
      'Commission pricing mode for the first business location (defaults to included_in_price when omitted)',
  })
  @IsOptional()
  @IsIn(COMMISSION_PRICING_MODES)
  commission_pricing_mode?: CommissionPricingMode;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description:
      'Weekly operating hours keyed by day of week; sets hours_confirmed = true when provided',
  })
  @IsOptional()
  @Validate(IsValidOperatingHoursConstraint)
  operating_hours?: OperatingHours;
}

export class SignupStartDto {
  @ApiPropertyOptional({ enum: ['en', 'fr'], description: 'Active language of the client creating the account' })
  @IsOptional()
  @Transform(({ value }) => normalizeSignupLanguage(value))
  preferred_language?: 'en' | 'fr';

  @ApiProperty()
  @IsString()
  @MinLength(1)
  first_name!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  last_name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsString()
  email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsString()
  phone_number?: string | null;

  @ApiPropertyOptional({ enum: PERSONA_IDS })
  @IsOptional()
  @IsIn(PERSONA_IDS)
  user_type_id?: 'client' | 'agent' | 'business';

  @ApiPropertyOptional({ type: [String], enum: PERSONA_IDS })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @IsIn(PERSONA_IDS, { each: true })
  personas?: Array<'client' | 'agent' | 'business'>;

  @ApiProperty({ type: SignupStartProfileDto })
  @ValidateNested()
  @Type(() => SignupStartProfileDto)
  profile!: SignupStartProfileDto;

  @ApiPropertyOptional({
    description: 'ISO 3166-1 alpha-2 country code (preferred over address.country)',
  })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(2)
  country?: string;

  @ApiPropertyOptional({
    type: SignupStoreLocationDto,
    description: 'First business location when Business persona is selected',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => SignupStoreLocationDto)
  store_location?: SignupStoreLocationDto;

  /** @deprecated Prefer country + store_location */
  @ApiPropertyOptional({ type: SignupStartAddressDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SignupStartAddressDto)
  address?: SignupStartAddressDto;

  @ApiPropertyOptional({
    description: 'Optional 6-character agent referral code for business signup',
    example: 'AB12CD',
  })
  @IsOptional()
  @IsString()
  @MaxLength(6)
  referral_agent_code?: string;

  @ApiPropertyOptional({
    description:
      'Optional business website (business persona). A bare domain such as "myremih.com" is stored as https://myremih.com/. Only http(s) URLs are accepted.',
    maxLength: 500,
    example: 'myremih.com',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  website?: string | null;

  @ApiPropertyOptional({
    description: 'Meta _fbc cookie (Click ID); do not hash',
  })
  @IsOptional()
  @IsString()
  fbc?: string;

  @ApiPropertyOptional({
    description: 'Meta _fbp cookie (Browser ID); do not hash',
  })
  @IsOptional()
  @IsString()
  fbp?: string;

  @ApiPropertyOptional({
    description: 'Page URL for Meta CompleteRegistration event_source_url',
  })
  @IsOptional()
  @IsString()
  eventSourceUrl?: string;

  @ApiPropertyOptional({
    enum: ['email', 'sms'],
    description:
      'Preferred OTP channel. Server validates contact exists for the channel.',
  })
  @IsOptional()
  @IsIn(['email', 'sms'] as const)
  verification_channel?: 'email' | 'sms';
}
