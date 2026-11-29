import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { RentalListingBufferHoursDto } from './rental-buffer-hours.dto';

export class UpdateRentalWeeklyAvailabilityDto {
  @ApiProperty({ minimum: 0, maximum: 6 })
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @ApiProperty()
  @IsBoolean()
  is_available!: boolean;

  @ApiProperty({ required: false })
  @ValidateIf((o) => o.is_available === true)
  @IsString()
  start_time?: string | null;

  @ApiProperty({ required: false })
  @ValidateIf((o) => o.is_available === true)
  @IsString()
  end_time?: string | null;
}

export class UpdateBusinessRentalListingDto extends RentalListingBufferHoursDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  pickup_instructions?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  dropoff_instructions?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  base_price_per_hour?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  base_price_per_day?: number;

  @ApiProperty({
    required: false,
    description:
      'Security deposit authorized/charged on top of the rental total (clients default an empty field to 8x the hourly rate, or 8x the day price / 12 without hourly)',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  security_deposit_amount?: number;

  @ApiProperty({
    required: false,
    default: false,
    description:
      'Charge a reservation fee at Reserve (flat 1.00 on the Stripe rail or 150 FCFA on Mobile Money, capped at the rental, counts toward the total). Off by default.',
  })
  @IsOptional()
  @IsBoolean()
  reservation_fee_enabled?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsInt()
  @Min(1)
  min_rental_hours?: number;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((o) => o.max_rental_hours != null)
  @IsInt()
  @Min(1)
  max_rental_hours?: number | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsInt()
  @Min(1)
  units_available?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiProperty({ required: false, description: 'Rent by the hour' })
  @IsOptional()
  @IsBoolean()
  offers_hourly?: boolean;

  @ApiProperty({ required: false, description: 'Rent by the day' })
  @IsOptional()
  @IsBoolean()
  offers_daily?: boolean;

  @ApiProperty({ required: false, type: [UpdateRentalWeeklyAvailabilityDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateRentalWeeklyAvailabilityDto)
  weekly_availability?: UpdateRentalWeeklyAvailabilityDto[];
}
