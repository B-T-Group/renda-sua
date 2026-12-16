import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import {
  BUSINESS_MAIN_INTERESTS,
  type BusinessMainInterest,
} from '../business-focus.util';

export class UpdateBusinessFocusDto {
  @ApiProperty({
    enum: BUSINESS_MAIN_INTERESTS,
    description: 'Whether this business sells products, rents items, or both.',
  })
  @IsIn(BUSINESS_MAIN_INTERESTS)
  main_interest!: BusinessMainInterest;
}
