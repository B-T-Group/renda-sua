import { REJECTION_CATEGORIES } from '../../item-appeals/item-recovery.constants';
import type { RejectionCategory } from '../../item-appeals/item-recovery.constants';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AcceptAiProposalDto {
  @ApiPropertyOptional({
    description:
      'Apply the suggested title (or the provided title override). Set to false to keep the current title. Defaults to true.',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  applyTitle?: boolean;

  @ApiPropertyOptional({
    description:
      'Apply the suggested description (or the provided description override). Set to false to keep the current description. Defaults to true.',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  applyDescription?: boolean;

  @ApiPropertyOptional({
    description:
      'Title to apply instead of the AI-proposed title. Ignored when applyTitle is false.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({
    description:
      'Description to apply instead of the AI-proposed description. Ignored when applyDescription is false.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  description?: string;

  @ApiPropertyOptional({
    description:
      'Change the item price. Defaults to false: the current price is kept unless this is true. When true, `price` (or the AI-suggested price when `price` is omitted) is applied.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  applyPrice?: boolean;

  @ApiPropertyOptional({
    description:
      'New price in the item currency. Only used when applyPrice is true.',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(99999999)
  price?: number;
}

export class AiReviewFeedbackDto {
  @ApiProperty({ enum: ['agree', 'disagree'] })
  @IsIn(['agree', 'disagree'])
  feedback!: 'agree' | 'disagree';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;
}

export class AiReviewOverrideDto {
  @ApiProperty({
    enum: ['force_approve', 'force_reject', 'force_requeue'],
  })
  @IsIn(['force_approve', 'force_reject', 'force_requeue'])
  action!: 'force_approve' | 'force_reject' | 'force_requeue';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  reason?: string;

  @ApiPropertyOptional({
    enum: REJECTION_CATEGORIES,
    description: 'Required when action = force_reject (A4).',
  })
  @IsOptional()
  @IsIn(REJECTION_CATEGORIES as unknown as string[])
  rejectionCategory?: RejectionCategory;
}
