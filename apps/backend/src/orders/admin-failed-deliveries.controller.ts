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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { RequirePermissions } from '../rbac/permissions.decorator';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { FailedDeliveriesService } from './failed-deliveries.service';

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
  constructor(private readonly failedDeliveries: FailedDeliveriesService) {}

  @Get('followups')
  @ApiOperation({ summary: 'List failed deliveries awaiting an ops follow-up with the seller' })
  @ApiQuery({ name: 'state', required: false, enum: ['open', 'closed'] })
  list(@Query('state') state?: string) {
    return this.failedDeliveries.listSellerFollowups(state === 'closed' ? 'closed' : 'open');
  }

  @Post(':orderId/followup/close')
  @ApiOperation({ summary: 'Close a follow-up once the seller has been settled by hand' })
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
}
