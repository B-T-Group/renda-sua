import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { MAX_URL_IMPORT_PRODUCTS } from '../url-import.constants';

export class ScanUrlImportDto {
  @ApiProperty({
    description: 'Public product or collection page URL (http or https)',
    example: 'https://shop.example.com/collections/shoes',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  url!: string;
}

export interface CandidateCreateOverride {
  name?: string;
  price?: number;
}

export class CreateUrlImportItemsDto {
  @ApiProperty({
    description: 'Candidate IDs selected by the merchant for draft creation',
    type: [String],
    maxItems: MAX_URL_IMPORT_PRODUCTS,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_URL_IMPORT_PRODUCTS)
  @IsString({ each: true })
  candidateIds!: string[];

  @ApiPropertyOptional({
    description: 'Optional business location UUID context',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  businessLocationId?: string;

  @ApiPropertyOptional({
    description: 'Optional per-candidate overrides (e.g. local price when currency mismatched)',
    type: 'object',
    additionalProperties: true,
  })
  @IsOptional()
  @IsObject()
  overrides?: Record<string, CandidateCreateOverride>;
}
