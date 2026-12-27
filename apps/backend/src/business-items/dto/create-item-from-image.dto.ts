import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateItemFromImageDto {
  @ApiProperty({
    description: 'Business image id to create the item from',
    format: 'uuid',
  })
  @IsUUID()
  @IsNotEmpty()
  imageId!: string;

  @ApiProperty({
    description:
      'Item name. Optional for eager draft creation — defaults to "Untitled product" when omitted.',
    required: false,
  })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({
    description: 'Category name (created if not existing)',
    required: false,
  })
  @IsString()
  @IsOptional()
  categoryName?: string;

  @ApiProperty({
    description: 'Subcategory name (created if not existing)',
    required: false,
  })
  @IsString()
  @IsOptional()
  subCategoryName?: string;

  @ApiProperty({
    description: 'Brand name (created if not existing)',
    required: false,
  })
  @IsString()
  @IsOptional()
  brandName?: string;

  @ApiProperty({
    description: 'Item description (if empty, AI can generate later)',
    required: false,
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Item price extracted from image (numeric value only)',
    required: false,
  })
  @IsNumber()
  @IsOptional()
  price?: number;

  @ApiProperty({
    description:
      'Currency code for the price (defaults to XAF when not provided and price is present)',
    required: false,
  })
  @IsString()
  @IsOptional()
  currency?: string;

  @ApiProperty({
    description:
      'Optional merchant hint describing the product (improves AI description when description is omitted)',
    required: false,
    maxLength: 200,
  })
  @IsString()
  @IsOptional()
  hint?: string;

  @ApiProperty({
    description: 'True when the item is used / pre-owned (not new)',
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  is_used?: boolean;

  @ApiProperty({
    description:
      'Shopper-facing size (clothing size, volume, shoe size, or L×W×H)',
    required: false,
  })
  @IsString()
  @IsOptional()
  dimensions?: string;
  @ApiProperty({ description: 'Product weight', required: false })
  @IsNumber()
  @IsOptional()
  weight?: number;

  @ApiProperty({
    description: 'Weight unit',
    enum: ['g', 'kg', 'lb', 'oz'],
    required: false,
  })
  @IsIn(['g', 'kg', 'lb', 'oz'])
  @IsOptional()
  weight_unit?: string;

  @ApiProperty({ description: 'Product color', required: false })
  @IsString()
  @MaxLength(80)
  @IsOptional()
  color?: string;

  @ApiProperty({ description: 'Product model', required: false })
  @IsString()
  @MaxLength(120)
  @IsOptional()
  model?: string;

  @ApiProperty({ required: false })
  @IsBoolean()
  @IsOptional()
  is_fragile?: boolean;

  @ApiProperty({ required: false })
  @IsBoolean()
  @IsOptional()
  is_perishable?: boolean;

  @ApiProperty({ required: false })
  @IsBoolean()
  @IsOptional()
  requires_special_handling?: boolean;
}

