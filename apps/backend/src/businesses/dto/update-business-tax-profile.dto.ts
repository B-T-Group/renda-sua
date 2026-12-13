import { ApiPropertyOptional } from '@nestjs/swagger';
import { TAX_NUMBER_MAX_LENGTH } from '../business-tax-profile.util';

export class UpdateBusinessTaxProfileDto {
  @ApiPropertyOptional({
    description: 'True when the business does not collect sales tax on its items (e.g. small supplier). Commission and service-fee tax still apply.',
  })
  is_tax_exempt?: boolean;

  @ApiPropertyOptional({ maxLength: TAX_NUMBER_MAX_LENGTH, nullable: true, example: '123456789RT0001' })
  gst_number?: string | null;

  @ApiPropertyOptional({ maxLength: TAX_NUMBER_MAX_LENGTH, nullable: true, example: '1234567890TQ0001' })
  qst_number?: string | null;
}
