import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { GeoScopeService } from '../rbac/geo-scope.service';
import type { GeoScope } from '../rbac/platform-permissions';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { RequirePermissions } from '../rbac/permissions.decorator';
import { AuthGuard } from '../auth/auth.guard';
import { ReqContext } from '../auth/req-context.decorator';
import type { RequestContext } from '../auth/request-context';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { WithdrawalRequestsService } from './withdrawal-requests.service';

class CreateWithdrawalRequestDto {
  accountId!: string;
  amount!: number;
  payoutMethod!: string;
  payoutDetails!: string;
  note?: string;
  withdrawalPin?: string;
  idempotencyKey?: string;
}

@ApiTags('withdrawal-requests')
@Controller()
@ApiBearerAuth()
export class WithdrawalRequestsController {
  constructor(
    private readonly service: WithdrawalRequestsService,
    private readonly hasuraUserService: HasuraUserService
  ) {}

  private async userId(ctx: RequestContext): Promise<string> {
    const id = (await this.hasuraUserService.getUser(ctx).catch(() => null))
      ?.id;
    if (!id)
      throw new UnauthorizedException({
        success: false,
        error: 'UNAUTHORIZED',
      });
    return id;
  }

  @Get('accounts/:accountId/withdrawal-options')
  @UseGuards(AuthGuard)
  @ApiOperation({
    summary:
      'Payout mode for this wallet: mobile_money, stripe, or manual_request',
  })
  async options(
    @ReqContext() ctx: RequestContext,
    @Param('accountId', new ParseUUIDPipe()) accountId: string
  ) {
    const userId = await this.userId(ctx);
    return {
      success: true,
      data: await this.service.getOptionsForAccount(userId, accountId),
    };
  }

  @Get('withdrawal-requests')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'List my manual withdrawal requests' })
  async mine(
    @ReqContext() ctx: RequestContext,
    @Query('accountId') accountId?: string
  ) {
    const userId = await this.userId(ctx);
    const requests = await this.service.listForUser(userId, {
      accountId:
        accountId && /^[0-9a-f-]{36}$/i.test(accountId) ? accountId : undefined,
    });
    return { success: true, data: requests.map(stripInternal) };
  }

  @Post('withdrawal-requests')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Request a manual withdrawal (markets without an automated payout)',
  })
  async create(
    @ReqContext() ctx: RequestContext,
    @Body() body: CreateWithdrawalRequestDto
  ) {
    const userId = await this.userId(ctx);
    const row = await this.service.create(userId, {
      accountId: String(body?.accountId ?? ''),
      amount: Number(body?.amount),
      payoutMethod: body?.payoutMethod,
      payoutDetails: body?.payoutDetails,
      note: body?.note,
      withdrawalPin: body?.withdrawalPin,
      idempotencyKey: body?.idempotencyKey,
    });
    return { success: true, data: stripInternal(row) };
  }

  @Post('withdrawal-requests/:id/cancel')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel my pending manual withdrawal request' })
  async cancel(
    @ReqContext() ctx: RequestContext,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    const userId = await this.userId(ctx);
    return {
      success: true,
      data: stripInternal(await this.service.cancelByUser(userId, id)),
    };
  }
}

@ApiTags('admin-withdrawal-requests')
@Controller('admin/withdrawal-requests')
@UseGuards(AdminAuthGuard)
// Money movement: superusers and finance admins holding the mobile-payments permission.
@RequirePermissions(PlatformPermissions.FINANCIAL_MOBILE_PAYMENTS)
@ApiBearerAuth()
export class AdminWithdrawalRequestsController {
  constructor(
    private readonly service: WithdrawalRequestsService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly geo: GeoScopeService
  ) {}

  /** Country-scoped finance admins only see and act on requests from their countries. */
  private async scope(): Promise<GeoScope> {
    return this.geo.require(PlatformPermissions.FINANCIAL_MOBILE_PAYMENTS);
  }

  private async adminId(): Promise<string> {
    const id = (await this.hasuraUserService.getUser())?.id;
    if (!id)
      throw new UnauthorizedException({
        success: false,
        error: 'UNAUTHORIZED',
      });
    return id;
  }

  @Get()
  @ApiOperation({ summary: 'Admin queue of manual withdrawal requests' })
  async list(
    @Query('status') status?: string,
    @Query('currency') currency?: string,
    @Query('country') country?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    const data = await this.service.listForAdmin({
      status,
      currency,
      countryCode: country,
      scope: await this.scope(),
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
    return { success: true, ...data };
  }

  @Get(':id')
  async detail(@Param('id', new ParseUUIDPipe()) id: string) {
    return {
      success: true,
      request: await this.service.getForAdmin(id, await this.scope()),
    };
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  async approve(@Param('id', new ParseUUIDPipe()) id: string) {
    return {
      success: true,
      request: await this.service.approve(
        await this.adminId(),
        id,
        await this.scope()
      ),
    };
  }

  @Post(':id/mark-paid')
  @HttpCode(HttpStatus.OK)
  async markPaid(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: { reference?: string; note?: string }
  ) {
    return {
      success: true,
      request: await this.service.markPaid(
        await this.adminId(),
        id,
        body?.reference ?? '',
        body?.note,
        await this.scope()
      ),
    };
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  async reject(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: { reason?: string }
  ) {
    return {
      success: true,
      request: await this.service.reject(
        await this.adminId(),
        id,
        body?.reason ?? '',
        await this.scope()
      ),
    };
  }
}

/** User-facing rows omit internal bookkeeping and admin identifiers. */
function stripInternal<T extends object>(row: T) {
  const {
    idempotency_key: _k,
    admin_note: _n,
    approved_by_user_id: _a,
    paid_by_user_id: _p,
    rejected_by_user_id: _r,
    ...rest
  } = row as T & Record<string, unknown>;
  return rest;
}
