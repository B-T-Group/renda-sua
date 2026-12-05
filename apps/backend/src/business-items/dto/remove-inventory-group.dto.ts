import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/** Every stock row for one item at one location, including option rows. */
export class RemoveInventoryGroupDto {
  @ApiProperty({
    type: [String],
    description: 'Inventory row ids for one item at one location',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  inventory_ids!: string[];
}
