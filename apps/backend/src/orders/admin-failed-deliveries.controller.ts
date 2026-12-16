import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { RequirePermissions } from '../rbac/permissions.decorator';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { FailedDeliveriesService } from './failed-deliveries.service';
import { FailedDeliveryReturnsService } from './failed-delivery-returns.service';

interface RequestWithUser {
  user: { id: string };
}

/**
 * Ops queue for failed deliveries that the platform refunded after the seller was
 * already paid (see docs/ops/failed-delivery-runbook.md).
 */
@ApiTags('admin')
@Controller('admin/failed-deliveries')
@UseGuards(AdminAuthGuard)
@RequirePermissions(PlatformPermissions.FINANCIAL_REFUNDS)
@ApiBearerAuth()
export class AdminFailedDeliveriesController {
  constructor(
    private readonly failedDeliveries: FailedDeliveriesService,
    private readonly returns: FailedDeliveryReturnsService
  ) {}

  @Get('followups')
  @ApiOperation({
    summary: 'List failed deliveries awaiting an ops follow-up with the seller',
  })
  @ApiQuery({ name: 'state', required: false, enum: ['open', 'closed'] })
  list(@Query('state') state?: string) {
    return this.failedDeliveries.listSellerFollowups(
      state === 'closed' ? 'closed' : 'open'
    );
  }

  @Post(':orderId/followup/close')
  @ApiOperation({
    summary: 'Close a follow-up once the seller has been settled by hand',
  })
  close(
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() body: { note?: string }
  ) {
    const note = body?.note?.trim();
    if (!note) {
      throw new HttpException('note is required', HttpStatus.BAD_REQUEST);
    }
    return this.failedDeliveries.closeSellerFollowup(orderId, note);
  }

  @Post(':orderId/return/handover')
  @ApiOperation({
    summary:
      'Ops: record the handover for the agent, or the hub delivering the item to the seller',
  })
  handover(
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body()
    body: { destination?: 'store' | 'hub'; reference?: string; note?: string },
    @Req() req: RequestWithUser
  ) {
    return this.returns.handover(
      orderId,
      { kind: 'admin', userId: req.user.id },
      body ?? {}
    );
  }

  @Post(':orderId/return/accept')
  @ApiOperation({
    summary:
      'Ops: accept the returned item on the seller’s behalf (runs the clawback for an item fault)',
  })
  accept(
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Req() req: RequestWithUser
  ) {
    return this.returns.accept(orderId, { kind: 'admin', userId: req.user.id });
  }

  @Post(':orderId/return/close')
  @ApiOperation({
    summary:
      'Ops: close a return settled outside the app (no clawback, no restock)',
  })
  closeReturn(
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() body: { note?: string },
    @Req() req: RequestWithUser
  ) {
    return this.returns.close(
      orderId,
      { kind: 'admin', userId: req.user.id },
      body?.note ?? ''
    );
  }
}
