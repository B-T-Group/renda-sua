import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export const AGENT_CONTRACT_ACTIVITIES = [
  'business_development',
  'courier',
  'both',
] as const;

export type AgentContractActivityDto = (typeof AGENT_CONTRACT_ACTIVITIES)[number];

export class EnsureAgentContractDto {
  @ApiPropertyOptional({ enum: ['en', 'fr'], description: 'Contract language' })
  @IsOptional()
  @IsIn(['en', 'fr'])
  language?: 'en' | 'fr';

  @ApiPropertyOptional({ description: 'Nationality written into the agreement' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  nationality?: string;

  @ApiPropertyOptional({ description: 'Government ID type written into the agreement' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  idType?: string;

  @ApiPropertyOptional({ description: 'Government ID number written into the agreement' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  idNumber?: string;

  @ApiPropertyOptional({ description: 'Government ID issue date written into the agreement' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  idIssueDate?: string;

  @ApiPropertyOptional({ description: 'Government ID expiry date written into the agreement' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  idExpiryDate?: string;

  @ApiPropertyOptional({
    enum: AGENT_CONTRACT_ACTIVITIES,
    description: 'Activity checkbox locked on the agreement',
  })
  @IsOptional()
  @IsIn(AGENT_CONTRACT_ACTIVITIES)
  activity?: AgentContractActivityDto;
}
