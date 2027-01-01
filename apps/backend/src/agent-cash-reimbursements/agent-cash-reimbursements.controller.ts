import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Body,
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
import { PlatformPermissions } from '../rbac/platform-permissions';
import { RequirePermissions } from '../rbac/permissions.decorator';
import { AuthGuard } from '../auth/auth.guard';
import { ReqContext } from '../auth/req-context.decorator';
import type { RequestContext } from '../auth/request-context';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { AgentCashReimbursementsService } from './agent-cash-reimbursements.service';

@ApiTags('agent-cash-reimbursements')
@Controller('agent/cash-reimbursements')
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class AgentCashReimbursementsController {
  constructor(
    private readonly service: AgentCashReimbursementsService,
    private readonly hasuraUserService: HasuraUserService
  ) {}

  private async userId(ctx: RequestContext): Promise<string> {
    const id = (await this.hasuraUserService.getUser(ctx).catch(() => null))?.id;
    if (!id) throw new UnauthorizedException({ success: false, error: 'UNAUTHORIZED' });
    return id;
  }

  @Get()
  @ApiOperation({ summary: 'List my failed-delivery cash reimbursements and their review status' })
  async mine(@ReqContext() ctx: RequestContext, @Query('limit') limit?: string) {
    const userId = await this.userId(ctx);
    return {
      success: true,
      data: await this.service.listForAgentUser(userId, limit ? Number(limit) : undefined),
    };
  }

  @Get('order/:orderId')
  @ApiOperation({ summary: 'My cash reimbursement status for one order' })
  async forOrder(
    @ReqContext() ctx: RequestContext,
    @Param('orderId', new ParseUUIDPipe()) orderId: string
  ) {
    const userId = await this.userId(ctx);
    return { success: true, data: await this.service.getForAgentUserOrder(userId, orderId) };
  }
}

@ApiTags('admin-agent-cash-reimbursements')
@Controller('admin/cash-reimbursements')
@UseGuards(AdminAuthGuard)
// Money movement: superusers and finance admins holding the mobile-payments permission.
@RequirePermissions(PlatformPermissions.FINANCIAL_MOBILE_PAYMENTS)
@ApiBearerAuth()
export class AdminAgentCashReimbursementsController {
  constructor(
    private readonly service: AgentCashReimbursementsService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly geo: GeoScopeService
  ) {}

  /** Country-scoped finance admins only see and act on reimbursements from their countries. */
  private async scope() {
    return this.geo.require(PlatformPermissions.FINANCIAL_MOBILE_PAYMENTS);
  }

  private async adminId(): Promise<string> {
    const id = (await this.hasuraUserService.getUser())?.id;
    if (!id) throw new UnauthorizedException({ success: false, error: 'UNAUTHORIZED' });
    return id;
  }

  @Get()
  @ApiOperation({ summary: 'Admin queue of agent cash reimbursements awaiting review' })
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
    return { success: true, reimbursement: await this.service.getForAdmin(id, await this.scope()) };
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve and credit the agent wallet once' })
  async approve(@Param('id', new ParseUUIDPipe()) id: string) {
    return {
      success: true,
      reimbursement: await this.service.approve(await this.adminId(), id, await this.scope()),
    };
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject with a reason; nothing is credited' })
  async reject(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: { reason?: string }
  ) {
    return {
      success: true,
      reimbursement: await this.service.reject(
        await this.adminId(),
        id,
        body?.reason ?? '',
        await this.scope()
      ),
    };
  }
}
