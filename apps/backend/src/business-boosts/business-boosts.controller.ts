import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { BoostAiService } from './boost-ai.service';
import { BoostInsightsService } from './boost-insights.service';
import { BusinessBoostsService } from './business-boosts.service';
import { BoostPaymentService } from './boost-payment.service';
import { UpdateBoostCreativeDto } from './dto/boost-creative.dto';
import { PayBusinessBoostDto, UnspentBoostChoiceDto } from './dto/boost-payment.dto';
import { CreateBusinessBoostDto } from './dto/create-business-boost.dto';

/**
 * Boost ads for businesses (backend only for now; no app screen yet).
 * Pay (wallet / Mobile Money / Stripe), refunds and the unspent extend-or-wallet choice are
 * MONEY endpoints (BoostPaymentService). Nothing here turns an ad ACTIVE except "extend" on a
 * boost that already ran.
 */
@ApiTags('business-boosts')
@Controller('business-boosts')
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class BusinessBoostsController {
  constructor(
    private readonly boosts: BusinessBoostsService,
    private readonly boostAi: BoostAiService,
    private readonly boostInsights: BoostInsightsService,
    private readonly boostPayments: BoostPaymentService,
    private readonly hasuraUserService: HasuraUserService
  ) {}

  @Get('packages')
  @ApiOperation({ summary: 'Boost packages: ad budget, Rendasua fee and total in the business currency' })
  async packages() {
    const { businessId } = await this.requireBusiness();
    return { success: true, data: await this.boosts.listPackagesForBusiness(businessId) };
  }

  @Post()
  @ApiOperation({ summary: 'Create a boost draft for one of the business locations' })
  async create(@Body() dto: CreateBusinessBoostDto) {
    const { businessId, userId } = await this.requireBusiness();
    return { success: true, data: await this.boosts.createDraft({ businessId, userId, dto }) };
  }

  @Get()
  @ApiOperation({ summary: 'List the business boosts, newest first' })
  async list(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    const { businessId } = await this.requireBusiness();
    return {
      success: true,
      data: await this.boosts.listForBusiness(businessId, Number(limit) || 20, Number(offset) || 0),
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'One boost of the business' })
  async get(@Param('id') id: string) {
    const { businessId } = await this.requireBusiness();
    return { success: true, data: await this.boosts.getForBusiness(businessId, id) };
  }

  @Post(':id/creatives/generate')
  @ApiOperation({ summary: 'AI: write FR/EN ad text and pick item photos (never alcohol), with a policy pre-check' })
  async generateCreatives(@Param('id') id: string) {
    const { businessId } = await this.requireBusiness();
    return { success: true, data: await this.boostAi.generateCreatives(businessId, id) };
  }

  @Get(':id/creatives')
  @ApiOperation({ summary: 'Creatives of one boost' })
  async creatives(@Param('id') id: string) {
    const { businessId } = await this.requireBusiness();
    return { success: true, data: await this.boostAi.listCreatives(businessId, id) };
  }

  @Patch(':id/creatives/:creativeId')
  @ApiOperation({ summary: 'Edit creative text (re-checked) or pick it' })
  async updateCreative(@Param('id') id: string, @Param('creativeId') creativeId: string, @Body() dto: UpdateBoostCreativeDto) {
    const { businessId } = await this.requireBusiness();
    return { success: true, data: await this.boostAi.updateCreative(businessId, id, creativeId, dto) };
  }

  @Get(':id/stats')
  @ApiOperation({ summary: 'Boost stats from our DB (synced from Meta every 2 hours): reach, clicks, CTR, spend vs budget, daily series' })
  async stats(@Param('id') id: string) {
    const { businessId } = await this.requireBusiness();
    return { success: true, data: await this.boostInsights.getStatsForBusiness(businessId, id) };
  }

  @Post(':id/pay')
  @ApiOperation({ summary: 'Pay a boost draft (budget + Rendasua fee) from the wallet or by Mobile Money / Stripe' })
  async pay(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: PayBusinessBoostDto) {
    const { businessId, userId, email } = await this.requireBusiness();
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

  @Post(':id/refund')
  @ApiOperation({ summary: 'Rejected by Meta and not fixed: full refund (budget + fee) to the wallet' })
  async refund(@Param('id', new ParseUUIDPipe()) id: string) {
    const { businessId } = await this.requireBusiness();
    return { success: true, data: await this.boostPayments.refundRejected(id, businessId) };
  }

  @Post(':id/resubmit')
  @ApiOperation({ summary: 'After fixing a rejected boost (edit the ad text), send it back for review' })
  async resubmit(@Param('id', new ParseUUIDPipe()) id: string) {
    const { businessId } = await this.requireBusiness();
    return { success: true, data: await this.boostPayments.resubmitRejected(id, businessId) };
  }

  @Post(':id/unspent')
  @ApiOperation({ summary: 'Finished with unspent budget: extend the run or refund the unspent budget to the wallet' })
  async unspent(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UnspentBoostChoiceDto) {
    const { businessId } = await this.requireBusiness();
    return { success: true, data: await this.boostPayments.settleUnspent({ boostId: id, businessId, choice: dto.choice }) };
  }

  private async requireBusiness(): Promise<{ businessId: string; userId: string; email: string | null }> {
    const user = await this.hasuraUserService.getUser();
    if (!user?.business?.id) {
      throw new HttpException({ success: false, error: 'User has no business' }, HttpStatus.FORBIDDEN);
    }
    return { businessId: user.business.id as string, userId: user.id as string, email: (user.email as string) ?? null };
  }
}
