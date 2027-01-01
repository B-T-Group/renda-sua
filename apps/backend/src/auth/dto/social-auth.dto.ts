import { normalizeSignupLanguage } from '../signup-language.util';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import {
  BUSINESS_ACTIVITIES,
  normalizeBusinessActivities,
} from '../business-activities.util';

/** Accepts ["store","rentals"] or "store,rentals"; drops unknown values. */
const toActivities = ({ value }: { value: unknown }) =>
  value === undefined || value === null
    ? undefined
    : normalizeBusinessActivities(value) ?? [];

export class NativeSocialAuthDto {
  @ApiPropertyOptional({ enum: ['en', 'fr'], description: 'Active language of the client creating the account' })
  @IsOptional()
  @Transform(({ value }) => normalizeSignupLanguage(value))
  preferred_language?: 'en' | 'fr';

  @ApiProperty({ enum: ['google', 'apple'] })
  @IsIn(['google', 'apple'])
  provider!: 'google' | 'apple';

  @ApiPropertyOptional({ description: 'Google ID token from native SDK' })
  @IsOptional()
  @IsString()
  idToken?: string;

  @ApiPropertyOptional({ description: 'Apple authorization code from native SDK' })
  @IsOptional()
  @IsString()
  authorizationCode?: string;

  @ApiPropertyOptional({ description: 'First name (Apple only returns on first sign-in)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ description: 'Last name (Apple only returns on first sign-in)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  intent?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  referralCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  surface?: string;

  @ApiPropertyOptional({
    enum: BUSINESS_ACTIVITIES,
    isArray: true,
    description:
      'Business activities chosen before signup (store, restaurant, rentals). Also accepts a comma-separated string.',
  })
  @IsOptional()
  @Transform(toActivities)
  @IsArray()
  @IsIn(BUSINESS_ACTIVITIES as unknown as string[], { each: true })
  businessActivities?: string[];

  @ApiPropertyOptional({ description: 'Opaque server-side signup draft id' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{16,64}$/)
  draftId?: string;
}

export class SocialLinkStartDto {
  @ApiProperty({ description: 'Signed linkToken or finishToken from social auth response' })
  @IsString()
  @MinLength(10)
  token!: string;

  @ApiPropertyOptional({ enum: ['email', 'sms'] })
  @IsOptional()
  @IsIn(['email', 'sms'])
  channel?: 'email' | 'sms';

  @ApiPropertyOptional({
    description:
      'Existing account email or phone when linking from the finish step ("Already have an account? Log in to link")',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  identifier?: string;
}

export class SocialLinkConfirmDto {
  @ApiProperty({ description: 'Signed linkToken or finishToken from social auth response' })
  @IsString()
  @MinLength(10)
  token!: string;

  @ApiProperty({ description: '4-8 digit OTP code' })
  @IsString()
  @Matches(/^\d{4,8}$/)
  code!: string;

  @ApiPropertyOptional({ enum: ['email', 'sms'] })
  @IsOptional()
  @IsIn(['email', 'sms'])
  channel?: 'email' | 'sms';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  identifier?: string;
}

export class SocialFinishSignupDto {
  @ApiPropertyOptional({ enum: ['en', 'fr'], description: 'Active language of the client creating the account' })
  @IsOptional()
  @Transform(({ value }) => normalizeSignupLanguage(value))
  preferred_language?: 'en' | 'fr';

  @ApiProperty({ description: 'Signed finishToken from social auth response' })
  @IsString()
  @MinLength(10)
  finishToken!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiProperty({ description: 'ISO 3166-1 alpha-2 country code (e.g. CM, GA, CA)' })
  @IsString()
  @Matches(/^[A-Za-z]{2}$/)
  countryCode!: string;

  @ApiProperty({ enum: ['client', 'business', 'agent'] })
  @IsIn(['client', 'business', 'agent'])
  persona!: 'client' | 'business' | 'agent';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  businessName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  referralCode?: string;

  @ApiProperty()
  @IsBoolean()
  acceptedTerms!: boolean;

  @ApiPropertyOptional({ description: 'Opaque server-side signup draft id' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{16,64}$/)
  draftId?: string;

  @ApiPropertyOptional({
    description:
      'Signup intent chosen before social sign-in (canonical or alias such as restaurant). Used when the signed token carries none.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  intent?: string;

  @ApiPropertyOptional({
    enum: BUSINESS_ACTIVITIES,
    isArray: true,
    description:
      'Business activities chosen before signup (store, restaurant, rentals). Saved on the new business; falls back to the activities or intent carried through the social round trip.',
  })
  @IsOptional()
  @Transform(toActivities)
  @IsArray()
  @IsIn(BUSINESS_ACTIVITIES as unknown as string[], { each: true })
  businessActivities?: string[];
}

export class MobileBrowserSocialStartDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  codeChallenge!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(35)
  preferred_language?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  intent?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  referralCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  surface?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsIn(BUSINESS_ACTIVITIES as unknown as string[], { each: true })
  businessActivities?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{16,64}$/)
  draftId?: string;
}

export class MobileBrowserSocialCompleteDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  code!: string;

  @ApiProperty()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43,128}$/)
  codeVerifier!: string;
}

export class MobileBrowserSocialRefreshDto {
  @ApiProperty()
  @IsString()
  @MinLength(10)
  @MaxLength(4096)
  refreshToken!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  activePersona?: string;
}
