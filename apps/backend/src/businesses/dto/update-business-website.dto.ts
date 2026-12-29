import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { BUSINESS_WEBSITE_MAX_LENGTH } from '../business-website.util';

export class UpdateBusinessWebsiteDto {
  @ApiProperty({
    nullable: true,
    required: false,
    maxLength: BUSINESS_WEBSITE_MAX_LENGTH,
    description:
      'Business website. A bare domain such as "myremih.com" is stored as https://myremih.com/. Only http(s) URLs are accepted. Null or blank clears it.',
    example: 'myremih.com',
  })
  @IsOptional()
  @IsString()
  @MaxLength(BUSINESS_WEBSITE_MAX_LENGTH)
  website?: string | null;
}
