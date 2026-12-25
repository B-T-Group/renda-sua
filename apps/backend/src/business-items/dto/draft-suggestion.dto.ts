import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';

export class ApplyDraftSuggestionDto {
  @ApiProperty({
    description: 'Which AI-suggested field to apply to the draft',
    enum: ['title', 'description'],
  })
  @IsIn(['title', 'description'])
  field!: 'title' | 'description';
}

export class DismissDraftSuggestionDto {
  @ApiProperty({
    description: 'Which AI suggestion to dismiss on the draft',
    enum: ['title', 'description', 'image'],
  })
  @IsIn(['title', 'description', 'image'])
  field!: 'title' | 'description' | 'image';

  @ApiProperty({
    description: 'Required when field is "image"',
    required: false,
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  imageId?: string;
}
