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
import { CatalogCacheService } from '../catalog-cache/catalog-cache.service';
import { BusinessReferralsService } from '../business-referrals/business-referrals.service';
import { ReferralProjectedPayoutService } from '../business-referral-payouts/referral-projected-payout.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { isActivePersona } from '../users/persona.util';
import { isBusinessMainInterest } from './business-focus.util';
import { checkBusinessName } from './business-name.util';
import { UpdateBusinessFocusDto } from './dto/update-business-focus.dto';
import { UpdateBusinessNameDto } from './dto/update-business-name.dto';
import { UpdateBusinessWebsiteDto } from './dto/update-business-website.dto';
import { normalizeBusinessWebsite } from './business-website.util';
import { UpdateBusinessTaxProfileDto } from './dto/update-business-tax-profile.dto';
import { checkTaxProfilePatch } from './business-tax-profile.util';
import { normalizeBusinessActivities } from '../auth/business-activities.util';

@ApiTags('businesses')
@Controller('businesses')
export class BusinessesController {
  constructor(
    private readonly businessReferralsService: BusinessReferralsService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly referralProjectedPayoutService: ReferralProjectedPayoutService,
    private readonly catalogCacheService: CatalogCacheService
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

  @Patch('me/name')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Rename the current business',
    description:
      'Owner only (the user whose business it is, acting as business). Saves businesses.name after trimming it to 2–80 characters. Nothing else changes: the business id, referral code and links stay the same, and contracts already signed keep the name they were signed with. Catalog caches are refreshed so the new name shows on stores and listings.',
  })
  @ApiBody({ type: UpdateBusinessNameDto })
  @ApiResponse({ status: 200, description: 'Business renamed' })
  @ApiResponse({ status: 400, description: 'Name missing, too short or too long' })
  @ApiResponse({ status: 403, description: 'User is not acting as a business' })
  async updateMyName(
    @ReqContext() ctx: RequestContext,
    @Body() dto: UpdateBusinessNameDto
  ) {
    const user = await this.hasuraUserService.getUser(ctx);
    const businessId = user?.business?.id;
    if (!businessId || !isActivePersona(user, 'business')) {
      throw new HttpException(
        { success: false, error: 'Business profile required' },
        HttpStatus.FORBIDDEN
      );
    }
    const check = checkBusinessName(dto?.name);
    if (!check.ok) {
      throw new HttpException(
        { success: false, error: check.error },
        HttpStatus.BAD_REQUEST
      );
    }
    const business = await this.hasuraSystemService.updateBusinessName(
      businessId,
      check.name
    );
    if (!business) {
      throw new HttpException(
        { success: false, error: 'Business not found' },
        HttpStatus.NOT_FOUND
      );
    }
    await this.refreshCatalogCache();
    return { success: true, business };
  }

  private async requireOwnBusinessId(ctx: RequestContext): Promise<string> {
    const user = await this.hasuraUserService.getUser(ctx);
    const businessId = user?.business?.id;
    if (!businessId || !isActivePersona(user, 'business')) {
      throw new HttpException(
        { success: false, error: 'Business profile required' },
        HttpStatus.FORBIDDEN
      );
    }
    return businessId;
  }

  @Get('me/signup-activities')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get the business activities chosen before signup',
    description:
      'Owner only. Returns signupActivities (any of store, restaurant, rentals) or null when none were saved, plus mainInterest. restaurantOnly is true when restaurant was the only activity; restaurantMixed is true when restaurant was picked with store and/or rentals, in which case business setup keeps the restaurant confirmation for the first location.',
  })
  @ApiResponse({ status: 200, description: 'Saved signup activities' })
  @ApiResponse({ status: 403, description: 'User is not acting as a business' })
  async getMySignupActivities(@ReqContext() ctx: RequestContext) {
    const businessId = await this.requireOwnBusinessId(ctx);
    const result = await this.hasuraSystemService.executeQuery<{
      businesses_by_pk: {
        signup_activities: string[] | null;
        main_interest: string | null;
      } | null;
    }>(
      'query BusinessSignupActivities($id: uuid!) { businesses_by_pk(id: $id) { signup_activities main_interest } }',
      { id: businessId }
    );
    if (!result.businesses_by_pk) {
      throw new HttpException({ success: false, error: 'Business not found' }, HttpStatus.NOT_FOUND);
    }
    const activities =
      normalizeBusinessActivities(result.businesses_by_pk.signup_activities) ??
      null;
    const hasRestaurant = !!activities?.includes('restaurant');
    return {
      success: true,
      signupActivities: activities,
      mainInterest: result.businesses_by_pk.main_interest ?? 'sell_items',
      restaurantOnly: hasRestaurant && activities?.length === 1,
      restaurantMixed: hasRestaurant && (activities?.length ?? 0) > 1,
    };
  }

  @Get('me/website')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get the current business website',
    description: 'Owner only. Returns website_url (absolute http(s) URL) or null when not set.',
  })
  @ApiResponse({ status: 200, description: 'Business website' })
  @ApiResponse({ status: 403, description: 'User is not acting as a business' })
  async getMyWebsite(@ReqContext() ctx: RequestContext) {
    const businessId = await this.requireOwnBusinessId(ctx);
    const result = await this.hasuraSystemService.executeQuery<{
      businesses_by_pk: { website_url: string | null } | null;
    }>(
      'query BusinessWebsite($id: uuid!) { businesses_by_pk(id: $id) { website_url } }',
      { id: businessId }
    );
    if (!result.businesses_by_pk) {
      throw new HttpException({ success: false, error: 'Business not found' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, website: result.businesses_by_pk.website_url ?? null };
  }

  @Patch('me/website')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Set or clear the current business website',
    description:
      'Owner only. Optional. Accepts a bare domain ("myremih.com" is stored as https://myremih.com/) or an http(s) URL; other schemes are rejected. Null or blank clears it. Shown to shoppers only in the store info sheet.',
  })
  @ApiBody({ type: UpdateBusinessWebsiteDto })
  @ApiResponse({ status: 200, description: 'Website saved' })
  @ApiResponse({ status: 400, description: 'Invalid website' })
  @ApiResponse({ status: 403, description: 'User is not acting as a business' })
  async updateMyWebsite(
    @ReqContext() ctx: RequestContext,
    @Body() dto: UpdateBusinessWebsiteDto
  ) {
    const businessId = await this.requireOwnBusinessId(ctx);
    const website = normalizeBusinessWebsite(dto?.website);
    const result = await this.hasuraSystemService.executeMutation<{
      update_businesses_by_pk: { id: string; website_url: string | null } | null;
    }>(
      'mutation UpdateBusinessWebsite($id: uuid!, $website: String) { update_businesses_by_pk(pk_columns: { id: $id }, _set: { website_url: $website }) { id website_url } }',
      { id: businessId, website }
    );
    if (!result.update_businesses_by_pk) {
      throw new HttpException({ success: false, error: 'Business not found' }, HttpStatus.NOT_FOUND);
    }
    await this.refreshCatalogCache();
    return { success: true, website: result.update_businesses_by_pk.website_url ?? null };
  }

  @Get('me/tax-profile')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get the current business tax profile',
    description:
      'Owner only. Returns is_tax_exempt and the optional GST/QST registration numbers printed on business statements.',
  })
  @ApiResponse({ status: 200, description: 'Tax profile' })
  @ApiResponse({ status: 403, description: 'User is not acting as a business' })
  async getMyTaxProfile(@ReqContext() ctx: RequestContext) {
    const businessId = await this.requireOwnBusinessId(ctx);
    const taxProfile = await this.hasuraSystemService.getBusinessTaxProfile(businessId);
    if (!taxProfile) {
      throw new HttpException({ success: false, error: 'Business not found' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, taxProfile };
  }

  @Patch('me/tax-profile')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update the current business tax profile',
    description:
      'Owner only. Tax exempt businesses are not charged item tax at checkout and earn only their price; commission and service-fee tax still apply. Status is frozen on each order at checkout, so changes affect new orders only. Blank GST/QST numbers are cleared.',
  })
  @ApiBody({ type: UpdateBusinessTaxProfileDto })
  @ApiResponse({ status: 200, description: 'Tax profile saved' })
  @ApiResponse({ status: 400, description: 'Invalid values' })
  @ApiResponse({ status: 403, description: 'User is not acting as a business' })
  async updateMyTaxProfile(
    @ReqContext() ctx: RequestContext,
    @Body() dto: UpdateBusinessTaxProfileDto
  ) {
    const businessId = await this.requireOwnBusinessId(ctx);
    const check = checkTaxProfilePatch(dto);
    if (!check.ok) {
      throw new HttpException({ success: false, error: check.error }, HttpStatus.BAD_REQUEST);
    }
    const taxProfile = await this.hasuraSystemService.updateBusinessTaxProfile(businessId, check.patch);
    if (!taxProfile) {
      throw new HttpException({ success: false, error: 'Business not found' }, HttpStatus.NOT_FOUND);
    }
    return { success: true, taxProfile };
  }

  private async refreshCatalogCache(): Promise<void> {
    try {
      await this.catalogCacheService.incrementGeneration('global');
    } catch {
      // Cached listings expire on their own; the rename itself already saved.
    }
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
