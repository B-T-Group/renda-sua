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
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { DelegationGuard } from './delegation.guard';
import { RequireDelegationPermissions } from './require-delegation-permissions.decorator';
import { DELEGATION_PERMISSIONS } from './delegation.constants';
import { DelegateOrdersService } from './delegate-orders.service';
import type { DelegationAccessContext } from './delegation.types';
import type {
  BatchOrderStatusChangeRequest,
  ConfirmOrderRequest,
  OrderStatusChangeRequest,
} from '../orders/orders.service';
import type { ResolutionRequest } from '../orders/failed-deliveries.service';
import { parseOrdersPage } from '../orders/orders-list-page.util';

@ApiTags('delegate')
@Controller('delegate')
@UseGuards(DelegationGuard)
@ApiBearerAuth()
export class DelegateOrdersController {
  constructor(private readonly service: DelegateOrdersService) {}

  @Get('actions-needed')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_READ)
  @ApiOperation({ summary: 'Pending orders at the active delegation location' })
  async actionsNeeded(@Req() req: { delegation: DelegationAccessContext }) {
    return { success: true, ...(await this.service.actionsNeeded(req.delegation)) };
  }

  @Get('failed-deliveries')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Failed deliveries at the active location' })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'resolution_type', required: false })
  async failedDeliveries(
    @Req() req: { delegation: DelegationAccessContext },
    @Query('status') status?: 'pending' | 'completed',
    @Query('resolution_type') resolution_type?: string
  ) {
    const failed_deliveries = await this.service.listFailedDeliveries(
      req.delegation,
      { status, resolution_type }
    );
    return { success: true, failed_deliveries };
  }

  @Get('failed-deliveries/:orderId')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Failed delivery detail at this location' })
  @ApiParam({ name: 'orderId' })
  async failedDeliveryDetail(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('orderId') orderId: string
  ) {
    return {
      success: true,
      failed_delivery: await this.service.getFailedDelivery(
        req.delegation,
        orderId
      ),
    };
  }

  @Post('failed-deliveries/:orderId/resolve')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Resolve a failed delivery at this location' })
  @ApiParam({ name: 'orderId' })
  async resolveFailed(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('orderId') orderId: string,
    @Body() body: ResolutionRequest
  ) {
    return this.service.resolveFailedDelivery(req.delegation, orderId, body);
  }

  @Get('failed-pickups')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Failed pickups at the active location' })
  @ApiQuery({ name: 'status', required: false })
  async failedPickups(
    @Req() req: { delegation: DelegationAccessContext },
    @Query('status') status?: 'pending' | 'completed'
  ) {
    const failed_pickups = await this.service.listFailedPickups(req.delegation, {
      status,
    });
    return { success: true, failed_pickups };
  }

  @Get('orders')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_READ)
  @ApiOperation({ summary: 'List orders for the active delegation location' })
  @ApiQuery({ name: 'filters', required: false })
  @ApiQuery({ name: 'before_created_at', required: false })
  @ApiQuery({ name: 'before_id', required: false })
  @ApiQuery({ name: 'page_size', required: false })
  async list(
    @Req() req: { delegation: DelegationAccessContext },
    @Query('filters') filters?: string,
    @Query('before_created_at') beforeCreatedAt?: string,
    @Query('before_id') beforeId?: string,
    @Query('page_size') pageSize?: string
  ) {
    const parsed = this.parseFilters(filters);
    const page = parseOrdersPage({
      before_created_at: beforeCreatedAt,
      before_id: beforeId,
      page_size: pageSize,
    });
    if (page) {
      return {
        success: true,
        ...(await this.service.listPage(req.delegation, parsed, page)),
      };
    }
    return { success: true, orders: await this.service.list(req.delegation, parsed) };
  }

  // Registered before 'orders/:id'.
  @Get('orders/summary')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_READ)
  @ApiOperation({
    summary: 'Active, completed, cancelled and failed counts for the location',
  })
  async summary(@Req() req: { delegation: DelegationAccessContext }) {
    return { success: true, summary: await this.service.summary(req.delegation) };
  }

  // Registered before 'orders/:id'.
  @Get('orders/sales')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_READ)
  @ApiOperation({
    summary: "Sales for a period at the active delegation location: summary, orders and sales by item",
  })
  @ApiQuery({ name: 'period', required: false, enum: ['today', 'yesterday', '7d', '30d'] })
  @ApiQuery({ name: 'status', required: false, enum: ['all', 'active', 'completed'] })
  async sales(
    @Req() req: { delegation: DelegationAccessContext },
    @Query('period') period?: string,
    @Query('status') status?: string
  ) {
    return this.service.sales(req.delegation, { period, status });
  }

  @Get('orders/:id/cancellation-preview')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Cancellation preview for a location order' })
  async cancellationPreview(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string
  ) {
    return this.service.cancellationPreview(req.delegation, id);
  }

  @Get('orders/:id/events')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_READ)
  @ApiOperation({ summary: 'Order events at this location' })
  async events(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string
  ) {
    return this.service.events(req.delegation, id);
  }

  @Get('orders/:orderId/messages')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_READ)
  @ApiOperation({ summary: 'Order messages at this location' })
  async messages(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('orderId') orderId: string
  ) {
    return { success: true, messages: await this.service.messages(req.delegation, orderId) };
  }

  @Post('orders/:orderId/messages/read')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_READ)
  @ApiOperation({ summary: 'Mark order messages as read for a location delegate' })
  async markMessagesRead(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('orderId') orderId: string,
    @Body() body: { lastReadMessageId: string }
  ) {
    return this.service.markMessagesRead(
      req.delegation,
      orderId,
      body.lastReadMessageId
    );
  }

  @Post('orders/:orderId/messages')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Post an order message as a location delegate' })
  async createMessage(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('orderId') orderId: string,
    @Body() body: { message: string; mentionedUserId?: string }
  ) {
    return {
      success: true,
      message: await this.service.createMessage(
        req.delegation,
        orderId,
        body.message,
        body.mentionedUserId
      ),
    };
  }

  @Get('orders/:orderId/mentionable-participants')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_READ)
  async mentionable(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('orderId') orderId: string
  ) {
    return {
      success: true,
      participants: await this.service.mentionable(req.delegation, orderId),
    };
  }

  @Get('orders/:orderId/messages/quick-templates')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  async quickTemplates(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('orderId') orderId: string
  ) {
    return {
      success: true,
      templates: await this.service.quickTemplates(req.delegation, orderId),
    };
  }

  @Post('orders/:orderId/messages/quick')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  async sendQuick(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('orderId') orderId: string,
    @Body() body: { templateId: string }
  ) {
    return {
      success: true,
      message: await this.service.sendQuick(
        req.delegation,
        orderId,
        body.templateId
      ),
    };
  }

  @Post('orders/:id/complete-cash-pickup')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({
    summary: 'Complete a Cash at Pickup order at this location after receiving cash',
  })
  async completeCashPickup(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string
  ) {
    return this.service.completeCashPickup(req.delegation, id);
  }

  @Get('orders/:id/pickup-noshow')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Preview a pickup no-show cancel at this location' })
  async pickupNoshow(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string
  ) {
    return this.service.pickupNoshowPreview(req.delegation, id);
  }

  @Get('orders/:id')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_READ)
  @ApiOperation({ summary: 'Order detail at this location' })
  async detail(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string
  ) {
    return { success: true, order: await this.service.getById(req.delegation, id) };
  }

  @Get('orders/acceptance/pending')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Pending acceptance interrupt for this location' })
  async pendingAcceptance(@Req() req: { delegation: DelegationAccessContext }) {
    return this.service.pendingAcceptance(req.delegation);
  }

  @Post('orders/busy')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Mark a location order as busy (extra prep)' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['orderId'],
      properties: { orderId: { type: 'string', format: 'uuid' } },
    },
  })
  async markBusy(
    @Req() req: { delegation: DelegationAccessContext },
    @Body() body: { orderId?: string }
  ) {
    const orderId = body?.orderId?.trim();
    if (!orderId) {
      return { success: false, message: 'orderId is required' };
    }
    return this.service.markBusy(req.delegation, orderId);
  }

  @Post('orders/confirm')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Confirm a location order' })
  async confirm(
    @Req() req: { delegation: DelegationAccessContext },
    @Body() body: ConfirmOrderRequest
  ) {
    return this.service.confirm(req.delegation, body);
  }

  @Post('orders/:id/table')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Assign, change or clear the table on an eat-in order' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        table_id: { type: 'string', format: 'uuid', nullable: true },
        table_label: { type: 'string', nullable: true, maxLength: 40 },
      },
    },
  })
  async assignTable(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string,
    @Body() body: { table_label?: string | null; table_id?: string | null }
  ) {
    return this.service.assignTable(
      req.delegation,
      id,
      body?.table_label ?? null,
      body?.table_id ?? null
    );
  }

  @Post('orders/complete_preparation')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  async completePreparation(
    @Req() req: { delegation: DelegationAccessContext },
    @Body() body: OrderStatusChangeRequest
  ) {
    return this.service.completePreparation(req.delegation, body);
  }

  @Post('orders/batch/complete_preparation')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  async completePreparationBatch(
    @Req() req: { delegation: DelegationAccessContext },
    @Body() body: BatchOrderStatusChangeRequest
  ) {
    return this.service.completePreparationBatch(req.delegation, body);
  }

  @Post('orders/cancel')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  async cancel(
    @Req() req: { delegation: DelegationAccessContext },
    @Body() body: OrderStatusChangeRequest
  ) {
    return this.service.cancel(req.delegation, body);
  }

  @Patch('orders/:id/status')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiBody({ schema: { properties: { status: { type: 'string' } } } })
  async updateStatus(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string,
    @Body() body: { status: string }
  ) {
    return this.service.updateStatus(req.delegation, id, body.status);
  }

  @Post('orders/:id/mark-shipped')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Mark a shipping order as shipped' })
  async markShipped(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string,
    @Body() body?: { tracking_number?: string; carrier?: string }
  ) {
    return this.service.markShipped(req.delegation, id, body);
  }

  @Patch('orders/:id/tracking')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Update carrier tracking for a shipped order' })
  async updateTracking(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string,
    @Body() body: { tracking_number: string; carrier?: string }
  ) {
    return this.service.updateTracking(req.delegation, id, body);
  }

  @Post('orders/:id/pickup-not-ready')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  async pickupNotReady(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string,
    @Body() body?: { extraMinutes?: number }
  ) {
    return this.service.pickupNotReady(req.delegation, id, body?.extraMinutes);
  }

  @Post('orders/:id/pickup-resume')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  async pickupResume(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string
  ) {
    return this.service.pickupResume(req.delegation, id);
  }

  @Post('orders/:id/pickup-reminder')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Remind the client to collect a ready pickup' })
  async pickupReminder(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string
  ) {
    return this.service.pickupReminder(req.delegation, id);
  }

  @Post('orders/:id/cancel-uncollected-pickup')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Cancel an uncollected pickup at this location' })
  async cancelUncollected(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string,
    @Body() body: { failure_reason_id: string; notes?: string }
  ) {
    return this.service.cancelUncollectedPickup(req.delegation, id, body);
  }

  @Post('orders/:id/fail-pickup')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiOperation({ summary: 'Mark a cooked-food pickup as failed' })
  async failPickup(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string,
    @Body() body: { failure_reason_id: string; notes?: string }
  ) {
    return this.service.failPickup(req.delegation, id, body);
  }

  @Post('orders/:id/initiate-pay-at-pickup-payment')
  @RequireDelegationPermissions(DELEGATION_PERMISSIONS.ORDERS_MANAGE)
  @ApiResponse({ status: 200, description: 'Payment request initiated' })
  async payAtPickup(
    @Req() req: { delegation: DelegationAccessContext },
    @Param('id') id: string,
    @Body() body?: { phone_number?: string }
  ) {
    return this.service.initiatePayAtPickup(
      req.delegation,
      id,
      body?.phone_number
    );
  }

  private parseFilters(filters?: string): unknown {
    if (!filters) return undefined;
    try {
      return JSON.parse(filters);
    } catch {
      return undefined;
    }
  }
}
