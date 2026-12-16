import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class ImageItemSuggestionsDto {
  @ApiProperty({
    description: 'Legacy single image id',
    required: false,
    format: 'uuid',
  })
  @IsUUID()
  @IsOptional()
  imageId?: string;

  @ApiProperty({
    description: 'All photo ids to analyze (preferred)',
    required: false,
    type: [String],
  })
  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  imageIds?: string[];

  @ApiProperty({
    description:
      'Optional short merchant hint describing what was photographed (e.g. "Coca-Cola Zero 1.5L")',
    required: false,
    maxLength: 200,
  })
  @IsString()
  @IsOptional()
  @MaxLength(200)
  hint?: string;

  @ApiProperty({
    description:
      'When true, treat the item as a cooked restaurant dish and use the food category taxonomy.',
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  isFoodItem?: boolean;

  @ApiProperty({
    description:
      'Location the item is being added to. When it is a restaurant (checked server-side against the caller\'s business), cooked dishes get a section from the fixed restaurant menu list.',
    required: false,
    format: 'uuid',
  })
  @IsUUID()
  @IsOptional()
  businessLocationId?: string;
}
