import { normalizeSignupLanguage } from '../signup-language.util';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  Max,
  Min,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  BUSINESS_ACTIVITIES,
  normalizeBusinessActivities,
} from '../business-activities.util';

const toActivities = ({ value }: { value: unknown }) =>
  value === undefined || value === null
    ? undefined
    : normalizeBusinessActivities(value) ?? [];

export class SignupDraftStoreLocationDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  street!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  city!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  region!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  postal_code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;
}

export class SignupDraftCheckoutIntentDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  inventoryItemId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  quantity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  variantId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(512)
  returnTo?: string;
}
export class SaveSignupDraftDto {
  @ApiPropertyOptional({ description: 'Existing opaque draft id to update in place' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{16,64}$/)
  draftId?: string;

  @ApiProperty({ enum: ['client', 'agent', 'business'] })
  @IsIn(['client', 'agent', 'business'])
  persona!: 'client' | 'agent' | 'business';

  @ApiProperty({ description: 'ISO 3166-1 alpha-2 country code (e.g. CA, CM, GA)' })
  @IsString()
  @Matches(/^[A-Za-z]{2}$/)
  country!: string;

  @ApiPropertyOptional({ enum: ['en', 'fr'] })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string;

  @ApiPropertyOptional({ enum: BUSINESS_ACTIVITIES, isArray: true })
  @IsOptional()
  @Transform(toActivities)
  @IsArray()
  @IsIn(BUSINESS_ACTIVITIES as unknown as string[], { each: true })
  activities?: Array<'store' | 'restaurant' | 'rentals'>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  businessName?: string;

  @ApiPropertyOptional({ type: SignupDraftStoreLocationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SignupDraftStoreLocationDto)
  storeLocation?: SignupDraftStoreLocationDto;

  @ApiPropertyOptional({ enum: ['delivery', 'commercial', 'both'] })
  @IsOptional()
  @IsIn(['delivery', 'commercial', 'both'])
  agentFocus?: 'delivery' | 'commercial' | 'both';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  referralCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  acceptedTerms?: boolean;

  @ApiPropertyOptional({ description: 'Email typed earlier by the user before switching to SSO' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  typedEmail?: string;

  @ApiPropertyOptional({ type: SignupDraftCheckoutIntentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SignupDraftCheckoutIntentDto)
  checkoutIntent?: SignupDraftCheckoutIntentDto;
}

export class SignupIdentifyDto {
  @ApiProperty({ description: 'Email address or E.164 phone number' })
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  identifier!: string;

  @ApiPropertyOptional({ description: 'Opaque server-side signup draft id' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{16,64}$/)
  draftId?: string;
}

export class SignupCompleteDraftDto {
  @ApiPropertyOptional({ enum: ['en', 'fr'], description: 'Active language of the client creating the account' })
  @IsOptional()
  @Transform(({ value }) => normalizeSignupLanguage(value))
  preferred_language?: 'en' | 'fr';

  @ApiProperty({ description: 'Verified OTP flow id returned by /auth/signup/identify' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  flowId!: string;

  @ApiProperty({ description: 'Opaque server-side signup draft id' })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{16,64}$/)
  draftId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  first_name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  last_name?: string;

  @ApiProperty()
  @IsBoolean()
  accept_terms!: boolean;
}
