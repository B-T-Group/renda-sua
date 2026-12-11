import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator';

export class AcceptManyResultsDto {
  @ApiProperty({
    description: 'Ready cleanup result ids to accept (1 to 50).',
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  resultIds!: string[];
}
