import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import { ReqContext } from '../auth/req-context.decorator';
import type { RequestContext } from '../auth/request-context';
import { HasuraUserService } from '../hasura/hasura-user.service';
import {
  AttachAgentMobilePaymentPhoneDto,
  ConfirmMobilePaymentPhoneDto,
  CreateMobilePaymentPhoneDto,
  UpdateMobilePaymentPhoneDto,
} from './mobile-payment-phones.dto';
import { MobilePaymentPhonesService } from './mobile-payment-phones.service';

@ApiTags('mobile-payment-phones')
@Controller('mobile-payment-phones')
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class MobilePaymentPhonesController {
  constructor(
    private readonly hasuraUserService: HasuraUserService,
    private readonly mobilePaymentPhonesService: MobilePaymentPhonesService
  ) {}

  @Get()
  @ApiOperation({ summary: 'List mobile payment phones for the current user' })
  async list(@ReqContext() ctx: RequestContext) {
    const userId = this.hasuraUserService.getUserId(ctx);
    const [phones, verificationMethod] = await Promise.all([
      this.mobilePaymentPhonesService.listForUser(userId),
      this.mobilePaymentPhonesService.getVerificationMethod(),
    ]);
    return { success: true, data: { phones, verificationMethod } };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add an unverified mobile payment phone' })
  async create(
    @ReqContext() ctx: RequestContext,
    @Body() body: CreateMobilePaymentPhoneDto
  ) {
    const userId = this.hasuraUserService.getUserId(ctx);
    const phone = await this.mobilePaymentPhonesService.createForUser(
      userId,
      body.countryCode,
      body.phoneNumber,
      body.setAsDefault === true
    );
    return { success: true, data: { phone } };
  }

  @Post('link-profile')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Link the profile phone into the Mobile Money registry and set it as default',
  })
  @ApiResponse({ status: 200, description: 'Profile phone linked or reason returned' })
  async linkProfile(@ReqContext() ctx: RequestContext) {
    const userId = this.hasuraUserService.getUserId(ctx);
    const result = await this.mobilePaymentPhonesService.linkProfilePhone(userId);
    return {
      success: true,
      data: {
        phone: result.phone,
        reason: result.reason ?? null,
      },
    };
  }

  @Post('agent/attach')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Attach a mobile payment phone to the agent profile' })
  async attachAgent(
    @ReqContext() ctx: RequestContext,
    @Body() body: AttachAgentMobilePaymentPhoneDto
  ) {
    const userId = this.hasuraUserService.getUserId(ctx);
    await this.mobilePaymentPhonesService.attachAgentPhone(
      userId,
      body.mobilePaymentPhoneId
    );
    return { success: true };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get mobile payment phone and verification status' })
  @ApiParam({ name: 'id', type: String })
  async getOne(@ReqContext() ctx: RequestContext, @Param('id') id: string) {
    const userId = this.hasuraUserService.getUserId(ctx);
    const status = await this.mobilePaymentPhonesService.getVerificationStatus(
      userId,
      id
    );
    return { success: true, data: status };
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edit mobile payment phone (clears verification)',
  })
  @ApiParam({ name: 'id', type: String })
  async update(
    @ReqContext() ctx: RequestContext,
    @Param('id') id: string,
    @Body() body: UpdateMobilePaymentPhoneDto
  ) {
    const userId = this.hasuraUserService.getUserId(ctx);
    const phone = await this.mobilePaymentPhonesService.updateForUser(
      userId,
      id,
      body.countryCode,
      body.phoneNumber
    );
    return { success: true, data: { phone } };
  }

  @Post(':id/default')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Set this registry phone as the client default Mobile Money number',
  })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 200, description: 'Phone marked as default' })
  @ApiResponse({ status: 404, description: 'Phone not found' })
  async setDefault(
    @ReqContext() ctx: RequestContext,
    @Param('id') id: string
  ) {
    const userId = this.hasuraUserService.getUserId(ctx);
    const phone = await this.mobilePaymentPhonesService.setDefaultForUser(
      userId,
      id
    );
    return { success: true, data: { phone } };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Unlink phone from locations and agent profile, then delete the registry row',
  })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 200, description: 'Phone unlinked and deleted' })
  @ApiResponse({ status: 404, description: 'Phone not found' })
  async remove(@ReqContext() ctx: RequestContext, @Param('id') id: string) {
    const userId = this.hasuraUserService.getUserId(ctx);
    await this.mobilePaymentPhonesService.deleteForUser(userId, id);
    return { success: true };
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Confirm a mobile money number by attestation (question method only)',
  })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({
    status: 200,
    description:
      'Phone marked verified (or already verified); linked location wallets released',
  })
  @ApiResponse({
    status: 400,
    description: 'Question method disabled',
  })
  async confirm(
    @ReqContext() ctx: RequestContext,
    @Param('id') id: string,
    @Body() body?: ConfirmMobilePaymentPhoneDto
  ) {
    const userId = this.hasuraUserService.getUserId(ctx);
    const phone = await this.mobilePaymentPhonesService.confirmVerification(
      userId,
      id,
      body?.businessLocationId
    );
    return { success: true, data: { phone } };
  }

  @Post(':id/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Start 150 XAF mobile-money verification (refunded after success)',
  })
  @ApiParam({ name: 'id', type: String })
  async verify(@ReqContext() ctx: RequestContext, @Param('id') id: string) {
    const userId = this.hasuraUserService.getUserId(ctx);
    const result = await this.mobilePaymentPhonesService.initiateVerification(
      userId,
      id
    );
    return { success: true, data: result };
  }
}
