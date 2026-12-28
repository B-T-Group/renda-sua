import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { RequirePermissions } from '../rbac/permissions.decorator';
import { PlatformPermissions } from '../rbac/platform-permissions';
import {
  PaymentMethodFeeConfigService,
  type UpdatePaymentMethodFeeConfigInput,
  type UpsertPaymentMethodFeeConfigInput,
} from './payment-method-fee-config.service';

interface RequestWithUser extends Request {
  user?: { id?: string };
}

@ApiTags('admin-payment-method-fees')
@Controller('admin/payment-method-fees')
@UseGuards(AdminAuthGuard)
@RequirePermissions(PlatformPermissions.CONFIG_COUNTRY_ONBOARDING)
@ApiBearerAuth()
export class AdminPaymentMethodFeesController {
  constructor(
    private readonly feeConfigService: PaymentMethodFeeConfigService
  ) {}

  @Get()
  @ApiOperation({ summary: 'List payment method fee configurations' })
  @ApiQuery({ name: 'countryCode', required: false })
  @ApiQuery({ name: 'provider', required: false })
  @ApiQuery({ name: 'activeOnly', required: false })
  async list(
    @Query('countryCode') countryCode?: string,
    @Query('provider') provider?: string,
    @Query('activeOnly') activeOnly?: string
  ) {
    const configs = await this.feeConfigService.listFeeConfigs({
      countryCode,
      provider,
      activeOnly: activeOnly === 'true',
    });
    return { success: true, configs };
  }

  @Post()
  @ApiOperation({
    summary:
      'Create or update a payment method fee configuration keyed by (countryCode, provider, network, currency)',
  })
  async upsert(
    @Body() body: UpsertPaymentMethodFeeConfigInput,
    @Req() request: RequestWithUser
  ) {
    const config = await this.feeConfigService.upsertFeeConfig(
      body,
      request.user?.id
    );
    return { success: true, config };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a payment method fee configuration by id' })
  async update(
    @Param('id') id: string,
    @Body() body: UpdatePaymentMethodFeeConfigInput,
    @Req() request: RequestWithUser
  ) {
    const config = await this.feeConfigService.updateFeeConfig(
      id,
      body,
      request.user?.id
    );
    return { success: true, config };
  }

  @Patch(':id/active')
  @ApiOperation({ summary: 'Toggle active status on a payment method fee config' })
  async toggleActive(
    @Param('id') id: string,
    @Body() body: { isActive: boolean },
    @Req() request: RequestWithUser
  ) {
    const config = await this.feeConfigService.toggleFeeConfigActive(
      id,
      Boolean(body?.isActive),
      request.user?.id
    );
    return { success: true, config };
  }
}
