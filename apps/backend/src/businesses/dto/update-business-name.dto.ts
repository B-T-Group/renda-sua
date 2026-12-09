import { ApiProperty } from '@nestjs/swagger';
import {
  BUSINESS_NAME_MAX_LENGTH,
  BUSINESS_NAME_MIN_LENGTH,
} from '../business-name.util';

export class UpdateBusinessNameDto {
  @ApiProperty({
    minLength: BUSINESS_NAME_MIN_LENGTH,
    maxLength: BUSINESS_NAME_MAX_LENGTH,
    description: 'New business name. Trimmed; 2–80 characters.',
    example: 'Acme Store',
  })
  name!: string;
}
