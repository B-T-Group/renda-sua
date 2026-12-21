import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export type BoostTargetMode = 'area' | 'city';

export class CreateBusinessBoostDto {
  @ApiPropertyOptional({ description: 'Superuser only: the business to boost on behalf of. Ignored when it is your own business.' })
  @IsOptional()
  @IsUUID()
  businessId?: string;

  @ApiPropertyOptional({
    description:
      'Store location to promote. Must have active items (400 otherwise). Omitted: the primary location if it has active items, else the first location that has some.',
  })
  @IsOptional()
  @IsUUID()
  businessLocationId?: string;

  @ApiProperty({ example: 'boost_7d' })
  @IsString()
  @Matches(/^[a-z0-9_]{3,40}$/)
  packageId!: string;

  @ApiPropertyOptional({ type: [String], enum: ['fr', 'en'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @IsIn(['fr', 'en'], { each: true })
  languages?: string[];

  @ApiPropertyOptional({ description: 'Business message to include in the ad', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  customText?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  websiteUrl?: string;

  @ApiPropertyOptional({ maxLength: 40 })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  contactPhone?: string;

  @ApiPropertyOptional({ enum: ['area', 'city'], default: 'area', description: 'Target an area around the store or a whole city in the merchant country' })
  @IsOptional()
  @IsIn(['area', 'city'])
  targetMode?: BoostTargetMode;

  @ApiPropertyOptional({ minimum: 1, maximum: 80, default: 10, description: 'Radius in km when targetMode is area' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(80)
  targetRadiusKm?: number;

  @ApiPropertyOptional({ maxLength: 120, description: 'City name in the merchant country when targetMode is city' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  targetCity?: string;
}
