import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateBoostCreativeDto {
  @ApiPropertyOptional({ maxLength: 40 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  headline?: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  primaryText?: string;

  @ApiPropertyOptional({ maxLength: 30 })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isSelected?: boolean;
}

export class ApproveBoostDto {
  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ description: 'Approve even if a selected creative was flagged by the policy pre-check' })
  @IsOptional()
  @IsBoolean()
  overridePolicy?: boolean;
}

export class RejectBoostDto {
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason!: string;
}
