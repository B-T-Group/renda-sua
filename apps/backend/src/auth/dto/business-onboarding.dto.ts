import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  BUSINESS_ACTIVITIES,
  type BusinessActivity,
} from '../business-activities.util';

export class SaveBusinessOnboardingActivitiesDto {
  @ApiProperty({
    description: 'Activities selected by the merchant',
    enum: BUSINESS_ACTIVITIES,
    isArray: true,
    example: ['store'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(BUSINESS_ACTIVITIES, { each: true })
  activities!: BusinessActivity[];

  @ApiPropertyOptional({ description: 'Optional referral code' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  referralCode?: string;
}

export class SaveBusinessOnboardingNameDto {
  @ApiProperty({
    description: 'Business name (used for all locations created during onboarding)',
    example: 'Chez Maman',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(160)
  name!: string;
}

export class SaveBusinessOnboardingAddressDto {
  @ApiProperty({ example: 'CM' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8)
  country!: string;

  @ApiProperty({ example: 'Rue de la Joie' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  street!: string;

  @ApiProperty({ example: 'Douala' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city!: string;

  @ApiProperty({ example: 'Littoral' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  region!: string;

  @ApiPropertyOptional({ example: '00237' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  postal_code?: string;

  @ApiPropertyOptional({ example: 4.0511 })
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional({ example: 9.7679 })
  @IsOptional()
  @IsNumber()
  longitude?: number;

  @ApiPropertyOptional({
    description: 'Optional business name if not already saved in Step 2',
  })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;
}
