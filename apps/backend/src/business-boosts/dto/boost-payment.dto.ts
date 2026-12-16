import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class PayBusinessBoostDto {
  @ApiProperty({ enum: ['wallet', 'rail'], description: 'wallet = Rendasua balance; rail = Mobile Money or Stripe (by country)' })
  @IsIn(['wallet', 'rail'])
  method!: 'wallet' | 'rail';

  @ApiPropertyOptional({ description: 'Mobile Money phone (MoMo rail only)' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone_number?: string;

  @ApiPropertyOptional({ enum: ['checkout', 'payment_sheet'] })
  @IsOptional()
  @IsIn(['checkout', 'payment_sheet'])
  stripe_payment_method?: 'checkout' | 'payment_sheet';
}

export class UnspentBoostChoiceDto {
  @ApiProperty({ enum: ['extend', 'wallet'] })
  @IsIn(['extend', 'wallet'])
  choice!: 'extend' | 'wallet';
}
