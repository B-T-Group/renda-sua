import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min, ValidateIf } from 'class-validator';
import {
  RENTAL_PICKUP_WINDOW_RANGE,
  RENTAL_RETURN_BUFFER_RANGE,
} from '../rental-buffers.policy';

const PICKUP_DOC =
  'Hours after the booked start the renter has to pick up (1-24). null inherits the next level.';
const BUFFER_DOC =
  'Hours after the booked end before the unit can be booked again and before overtime starts (0-24). null inherits the next level.';

/** Listing-level overrides on rental_location_listings. */
export class RentalListingBufferHoursDto {
  @ApiPropertyOptional({ nullable: true, minimum: 1, maximum: 24, description: PICKUP_DOC })
  @IsOptional()
  @ValidateIf((o) => o.pickup_window_hours !== null)
  @IsInt()
  @Min(RENTAL_PICKUP_WINDOW_RANGE.min)
  @Max(RENTAL_PICKUP_WINDOW_RANGE.max)
  pickup_window_hours?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, maximum: 24, description: BUFFER_DOC })
  @IsOptional()
  @ValidateIf((o) => o.return_buffer_hours !== null)
  @IsInt()
  @Min(RENTAL_RETURN_BUFFER_RANGE.min)
  @Max(RENTAL_RETURN_BUFFER_RANGE.max)
  return_buffer_hours?: number | null;
}

/** Business and location defaults (businesses / business_locations rental_* columns). */
export class RentalDefaultBufferHoursDto {
  @ApiPropertyOptional({ nullable: true, minimum: 1, maximum: 24, description: PICKUP_DOC })
  @IsOptional()
  @ValidateIf((o) => o.rental_pickup_window_hours !== null)
  @IsInt()
  @Min(RENTAL_PICKUP_WINDOW_RANGE.min)
  @Max(RENTAL_PICKUP_WINDOW_RANGE.max)
  rental_pickup_window_hours?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, maximum: 24, description: BUFFER_DOC })
  @IsOptional()
  @ValidateIf((o) => o.rental_return_buffer_hours !== null)
  @IsInt()
  @Min(RENTAL_RETURN_BUFFER_RANGE.min)
  @Max(RENTAL_RETURN_BUFFER_RANGE.max)
  rental_return_buffer_hours?: number | null;
}
