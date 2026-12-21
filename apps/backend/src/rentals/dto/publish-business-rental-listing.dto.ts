import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

export class PublishBusinessRentalListingDto {
  @ApiPropertyOptional({
    description: 'Required when publishing a take-home listing that is not yet acknowledged',
  })
  @IsOptional()
  @IsBoolean()
  take_home_acknowledged?: boolean;
}
