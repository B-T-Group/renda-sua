import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Post,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { BoostAdPreviewService } from './boost-ad-preview.service';
import { BoostCatalogService } from './boost-catalog.service';
import { BoostInsightsService } from './boost-insights.service';
import { BoostLifecycleService } from './boost-lifecycle.service';
import { BusinessBoostsService } from './business-boosts.service';
import { BoostPaymentService } from './boost-payment.service';
import { BoostScopeService, type BoostCaller } from './boost-scope.service';
import { PayBusinessBoostDto, UnspentBoostChoiceDto } from './dto/boost-payment.dto';
import { CreateBusinessBoostDto } from './dto/create-business-boost.dto';

/**
 * Boost ads for businesses (backend only for now; no app screen yet).
 * Pay (wallet / Mobile Money / Stripe), refunds and the unspent extend-or-wallet choice are
 * MONEY endpoints (BoostPaymentService). Apart from "extend" on a boost that already ran, only
 * resume turns a paused ad ACTIVE again.
 */
@ApiTags('business-boosts')
@Controller('business-boosts')
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class BusinessBoostsController {
  constructor(
    private readonly boosts: BusinessBoostsService,
    private readonly boostCatalog: BoostCatalogService,
    private readonly boostInsights: BoostInsightsService,
    private readonly boostAdPreview: BoostAdPreviewService,
    private readonly boostPayments: BoostPaymentService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly boostScope: BoostScopeService,
    private readonly boostLifecycle: BoostLifecycleService
  ) {}

  @Get('packages')
  @ApiOperation({ summary: 'Boost packages: ad budget, Rendasua fee and total in the business currency' })
  async packages(@Query('businessId') requestedBusinessId?: string) {
    const { businessId } = await this.boostScope.resolveBoostScope(await this.caller(), requestedBusinessId);
    return { success: true, data: await this.boosts.listPackagesForBusiness(businessId) };
  }

  @Get('catalog-preview')
  @ApiOperation({ summary: 'Up to 10 of the business products the boost carousel can show (never alcohol); empty means nothing to boost' })
  async catalogPreview(@Query('businessId') requestedBusinessId?: string) {
    const { businessId } = await this.boostScope.resolveBoostScope(await this.caller(), requestedBusinessId);
    await this.boosts.assertEligible(businessId);
    return { success: true, data: await this.boostCatalog.previewForBusiness(businessId) };
  }

  @Get('eligibility')
  @ApiOperation({ summary: 'Whether the business can boost: at least 5 items and a country with online payments' })
  async eligibility(@Query('businessId') requestedBusinessId?: string) {
    const { businessId } = await this.boostScope.resolveBoostScope(await this.caller(), requestedBusinessId);
    return { success: true, data: await this.boosts.getEligibility(businessId) };
  }

  @Get('target')
  @ApiOperation({ summary: 'The business and its active stores for the boost create screen (a superuser may pass any businessId)' })
  async target(@Query('businessId') requestedBusinessId?: string) {
    const { businessId } = await this.boostScope.resolveBoostScope(await this.caller(), requestedBusinessId);
    const [target, eligibility] = await Promise.all([
      this.boostScope.getTarget(businessId),
      this.boosts.getEligibility(businessId),
    ]);
    return { success: true, data: { ...target, eligibility } };
  }

  @Post()
  @ApiOperation({ summary: 'Create a boost draft for one of the business locations (a superuser may pass businessId to boost another business)' })
  async create(@Body() dto: CreateBusinessBoostDto) {
    const { businessId, callerUserId: userId } = await this.boostScope.resolveBoostScope(await this.caller(), dto.businessId);
    return { success: true, data: await this.boosts.createDraft({ businessId, userId, dto }) };
  }

  @Get()
  @ApiOperation({ summary: 'List the business boosts, newest first' })
  async list(
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('businessId') requestedBusinessId?: string,
    @Query('includeEligibility') includeEligibility?: string
  ) {
    const { businessId } = await this.boostScope.resolveBoostScope(await this.caller(), requestedBusinessId);
    const list = this.boosts.listForBusiness(businessId, Number(limit) || 20, Number(offset) || 0);
    if (includeEligibility === 'true') {
      const [data, eligibility] = await Promise.all([list, this.boosts.getEligibility(businessId)]);
      return { success: true, data, eligibility };
    }
    return { success: true, data: await list };
  }

  @Get(':id')
  @ApiOperation({ summary: 'One boost of the business' })
  async get(@Param('id') id: string, @Query('includeEligibility') includeEligibility?: string) {
    const businessId = await this.boostScope.resolveBoostBusinessForId(await this.caller(), id);
    if (includeEligibility === 'true') {
      const [data, eligibility] = await Promise.all([
        this.boosts.getForBusiness(businessId, id),
        this.boosts.getEligibility(businessId),
      ]);
      return { success: true, data, eligibility };
    }
    return { success: true, data: await this.boosts.getForBusiness(businessId, id) };
  }

  @Get(':id/stats')
  @ApiOperation({ summary: 'Boost stats from our DB (synced from Meta every 2 hours): reach, clicks, CTR, spend vs budget, daily series' })
  async stats(@Param('id') id: string) {
    const businessId = await this.boostScope.resolveBoostBusinessForId(await this.caller(), id);
    return { success: true, data: await this.boostInsights.getStatsForBusiness(businessId, id) };
  }

  @Get(':id/ad-preview')
  @ApiOperation({ summary: 'On-demand Meta preview link for the boost ad (own boosts): { available, preview_url, width, height }; available=false before the ad exists on Meta' })
  async adPreview(@Param('id') id: string) {
    const businessId = await this.boostScope.resolveBoostBusinessForId(await this.caller(), id);
    return { success: true, data: await this.boostAdPreview.getForBusiness(businessId, id) };
  }

  @Post(':id/pay')
  @ApiOperation({ summary: 'Pay a boost draft (budget + Rendasua fee) from the wallet or by Mobile Money / Stripe' })
  async pay(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: PayBusinessBoostDto) {
    const caller = await this.caller();
    const businessId = await this.boostScope.resolveBoostBusinessForId(caller, id);
    const { userId, email } = caller;
    return {
      success: true,
      data: await this.boostPayments.initiatePayment({
        businessId,
        userId,
        boostId: id,
        method: dto.method,
        phoneNumber: dto.phone_number,
        email,
        stripePaymentMethod: dto.stripe_payment_method,
      }),
    };
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel a boost that is still a draft or awaiting payment (closes any open Stripe Checkout / PaymentIntent)' })
  async cancel(@Param('id', new ParseUUIDPipe()) id: string) {
    const businessId = await this.boostScope.resolveBoostBusinessForId(await this.caller(), id);
    return { success: true, data: await this.boostPayments.cancelUnpaidBoost(id, businessId) };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete = cancel a draft or awaiting-payment boost (same as POST :id/cancel; the row is kept as cancelled for payment history)' })
  async remove(@Param('id', new ParseUUIDPipe()) id: string) {
    const businessId = await this.boostScope.resolveBoostBusinessForId(await this.caller(), id);
    return { success: true, data: await this.boostPayments.cancelUnpaidBoost(id, businessId) };
  }

  @Post(':id/refund')
  @ApiOperation({ summary: 'Rejected by Meta and not fixed: full refund (budget + fee) to the wallet' })
  async refund(@Param('id', new ParseUUIDPipe()) id: string) {
    const businessId = await this.boostScope.resolveBoostBusinessForId(await this.caller(), id);
    return { success: true, data: await this.boostPayments.refundRejected(id, businessId) };
  }

  @Post(':id/resubmit')
  @ApiOperation({ summary: 'After fixing a rejected boost (edit the ad text), send it back for review' })
  async resubmit(@Param('id', new ParseUUIDPipe()) id: string) {
    const businessId = await this.boostScope.resolveBoostBusinessForId(await this.caller(), id);
    return { success: true, data: await this.boostPayments.resubmitRejected(id, businessId) };
  }

  @Post(':id/unspent')
  @ApiOperation({ summary: 'Finished with unspent budget: extend the run or refund the unspent budget to the wallet' })
  async unspent(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UnspentBoostChoiceDto) {
    const businessId = await this.boostScope.resolveBoostBusinessForId(await this.caller(), id);
    return { success: true, data: await this.boostPayments.settleUnspent({ boostId: id, businessId, choice: dto.choice }) };
  }

  @Post(':id/pause')
  @ApiOperation({ summary: 'Pause a boost under Meta review or running while its budget is not spent (idempotent; owner or superuser)' })
  async pause(@Param('id', new ParseUUIDPipe()) id: string) {
    const { businessId, pausedBy } = await this.boostScope.resolveBoostActorForId(await this.caller(), id);
    return { success: true, data: await this.boostLifecycle.pause({ boostId: id, businessId, by: pausedBy }) };
  }

  @Post(':id/resume')
  @ApiOperation({ summary: 'Resume a paused boost while its budget is not spent: end = now + duration, ACTIVE on Meta (idempotent; 400 once the budget is spent)' })
  async resume(@Param('id', new ParseUUIDPipe()) id: string) {
    const businessId = await this.boostScope.resolveBoostBusinessForId(await this.caller(), id);
    return { success: true, data: await this.boostLifecycle.resume({ boostId: id, businessId }) };
  }

  /** The signed-in user and the business they own (null for e.g. a superuser with no business). */
  private async caller(): Promise<BoostCaller & { email: string | null }> {
    const user = await this.hasuraUserService.getUser();
    if (!user?.id) throw new HttpException({ success: false, error: 'User not found' }, HttpStatus.UNAUTHORIZED);
    return {
      userId: user.id as string,
      ownBusinessId: (user.business?.id as string | undefined) ?? null,
      email: (user.email as string) ?? null,
    };
  }
}
