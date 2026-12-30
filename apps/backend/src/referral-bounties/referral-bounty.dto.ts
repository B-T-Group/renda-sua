import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { BOUNTY_PERSONAS, REJECTION_CODES, type RejectionCode, type BountyPersona, type CampaignInput } from './referral-bounty.policy';

export class CampaignDto implements CampaignInput {
  @IsString() @MaxLength(120) name!: string;
  @IsString() @MaxLength(2) countryCode!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2) @IsIn(BOUNTY_PERSONAS, { each: true }) personas!: BountyPersona[];
  @IsInt() @Min(1) @Max(1_000_000) bountyAmount!: number;
  @IsInt() @Min(1) @Max(100_000_000) budgetAmount!: number;
  @IsInt() @Min(1) @Max(100) minItems!: number;
  @IsOptional() @IsInt() @Min(1) @Max(1000) maxBountiesPerReferrer?: number | null;
  @IsBoolean() whatsappEnabled!: boolean;
  @IsISO8601() startsAt!: string;
  @IsISO8601() endsAt!: string;
  @IsString() @MaxLength(80) pushTitleEn!: string;
  @IsString() @MaxLength(240) pushBodyEn!: string;
  @IsString() @MaxLength(80) pushTitleFr!: string;
  @IsString() @MaxLength(240) pushBodyFr!: string;
  @IsString() @MaxLength(80) businessPushTitleEn!: string;
  @IsString() @MaxLength(240) businessPushBodyEn!: string;
  @IsString() @MaxLength(80) businessPushTitleFr!: string;
  @IsString() @MaxLength(240) businessPushBodyFr!: string;
}

export class ReviewDto {
  @IsIn(['approve', 'reject']) decision!: 'approve' | 'reject';
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(REJECTION_CODES.length) @IsIn(REJECTION_CODES, { each: true })
  reasonCodes?: RejectionCode[];
}
