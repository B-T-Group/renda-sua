import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class NativeSocialAuthDto {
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
  @ApiProperty({ description: 'Signed finishToken from social auth response' })
  @IsString()
  @MinLength(10)
  finishToken!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName!: string;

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
}
