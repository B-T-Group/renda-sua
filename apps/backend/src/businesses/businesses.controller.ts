import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Patch,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { Throttle } from '@nestjs/throttler';
import { PUBLIC_REFERRAL_LOOKUP_THROTTLE } from '../common/utils/mask-name.util';
import { ReqContext } from '../auth/req-context.decorator';
import type { RequestContext } from '../auth/request-context';
import { BusinessReferralsService } from '../business-referrals/business-referrals.service';
import { ReferralProjectedPayoutService } from '../business-referral-payouts/referral-projected-payout.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { isActivePersona } from '../users/persona.util';
import { isBusinessMainInterest } from './business-focus.util';
import { UpdateBusinessFocusDto } from './dto/update-business-focus.dto';

@ApiTags('businesses')
@Controller('businesses')
export class BusinessesController {
  constructor(
    private readonly businessReferralsService: BusinessReferralsService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly referralProjectedPayoutService: ReferralProjectedPayoutService
  ) {}

  @Public()
  @Throttle(PUBLIC_REFERRAL_LOOKUP_THROTTLE)
  @Get('public/by-code/:businessCode')
  @ApiOperation({
    summary: 'Get business name by referral code (public)',
    description:
      'Public endpoint that returns the display name of a business given their 6-character referral code.',
  })
  @ApiParam({
    name: 'businessCode',
    description: 'Business referral code (6-character alphanumeric)',
    example: 'AB12CD',
  })
  @ApiResponse({
    status: 200,
    description: 'Business found for given code',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        businessCode: { type: 'string', example: 'AB12CD' },
        businessName: { type: 'string', example: 'Acme Store' },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'No business found for the provided code',
  })
  async getBusinessByReferralCode(
    @Param('businessCode') businessCode: string
  ) {
    const normalized =
      this.businessReferralsService.normalizeReferralCode(businessCode);
    if (!normalized) {
      throw new HttpException(
        { success: false, error: 'Invalid referral code format' },
        HttpStatus.BAD_REQUEST
      );
    }

    const lookup =
      await this.businessReferralsService.findBusinessByCode(normalized);
    if (!lookup || lookup.lifecycleStatus === 'suspended') {
      throw new HttpException(
        { success: false, error: 'Business not found' },
        HttpStatus.NOT_FOUND
      );
    }

    return {
      success: true,
      businessCode: normalized,
      businessName: lookup.businessName,
    };
  }

  @Patch('me/focus')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Set what the current business does (sell, rent, or both)',
    description:
      'Saves businesses.main_interest and stamps main_interest_confirmed_at, so the app stops asking.',
  })
  @ApiBody({ type: UpdateBusinessFocusDto })
  @ApiResponse({ status: 200, description: 'Focus updated' })
  @ApiResponse({ status: 400, description: 'Invalid main_interest' })
  @ApiResponse({ status: 403, description: 'User is not acting as a business' })
  async updateMyFocus(
    @ReqContext() ctx: RequestContext,
    @Body() dto: UpdateBusinessFocusDto
  ) {
    const user = await this.hasuraUserService.getUser(ctx);
    const businessId = user?.business?.id;
    if (!businessId || !isActivePersona(user, 'business')) {
      throw new HttpException(
        { success: false, error: 'Business profile required' },
        HttpStatus.FORBIDDEN
      );
    }
    const mainInterest = dto?.main_interest;
    if (!isBusinessMainInterest(mainInterest)) {
      throw new HttpException(
        { success: false, error: 'Invalid main_interest' },
        HttpStatus.BAD_REQUEST
      );
    }
    const business = await this.hasuraSystemService.updateBusinessMainInterest(
      businessId,
      mainInterest
    );
    return { success: true, business };
  }

  @Get('me/referred-businesses')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List businesses referred by the current business',
  })
  @ApiResponse({ status: 200, description: 'Referred businesses list' })
  async getMyReferredBusinesses(@ReqContext() ctx: RequestContext) {
    const user = await this.hasuraUserService.getUser(ctx);
    const businessId = user?.business?.id;
    if (!businessId) {
      throw new HttpException(
        { success: false, error: 'Business profile required' },
        HttpStatus.FORBIDDEN
      );
    }
    const businesses =
      await this.businessReferralsService.listReferredBusinesses(businessId);
    return { success: true, businesses };
  }

  @Get('me/referral-payout-projection')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Projected Saturday referral payout for the current business',
    description:
      'Counts approved unpaid referred businesses that meet the catalog bar, using the same rules as the weekly Saturday payout.',
  })
  @ApiResponse({ status: 200, description: 'Projected referral payout' })
  @ApiResponse({ status: 403, description: 'User is not a business' })
  async getReferralPayoutProjection(@ReqContext() ctx: RequestContext) {
    const user = await this.hasuraUserService.getUser(ctx);
    const businessId = user?.business?.id;
    if (!businessId) {
      throw new HttpException(
        { success: false, error: 'Business profile required' },
        HttpStatus.FORBIDDEN
      );
    }
    const projection = await this.referralProjectedPayoutService.forBusiness(
      businessId,
      user.id
    );
    return { success: true, ...projection };
  }

  @Get('me/referrals-summary')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get business referral code and referral summary for current business',
  })
  @ApiResponse({
    status: 200,
    description: 'Referral summary',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        businessCode: { type: 'string' },
        referralAmount: { type: 'number' },
        currency: { type: 'string' },
        countryCode: { type: 'string', nullable: true },
        minApprovedItems: { type: 'number' },
        referredCount: { type: 'number' },
        paidCount: { type: 'number' },
      },
    },
  })
  async getMyReferralsSummary(@ReqContext() ctx: RequestContext) {
    const user = await this.hasuraUserService.getUser(ctx);
    const businessId = user?.business?.id;
    if (!businessId) {
      throw new HttpException(
        { success: false, error: 'Business profile required' },
        HttpStatus.FORBIDDEN
      );
    }
    const summary =
      await this.businessReferralsService.getReferralsSummary(businessId);
    return { success: true, ...summary };
  }
}
