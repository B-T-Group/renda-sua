import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import {
  AdminReviewDto,
  AttachManufacturerQuoteDto,
  IssueProformaDto,
  ManufacturerConfirmDto,
  RecordShipmentDto,
} from './dto/admin-export-order.dto';
import { ExportOrdersAdminService } from './export-orders-admin.service';
import { ExportOrdersFulfillmentService } from './export-orders-fulfillment.service';
import { ExportOrdersService } from './export-orders.service';

@ApiTags('business-export-orders')
@Controller('business/export-orders')
@UseGuards(AuthGuard)
@ApiBearerAuth()
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class BusinessExportOrdersController {
  constructor(
    private readonly exportOrders: ExportOrdersService,
    private readonly fulfillment: ExportOrdersFulfillmentService,
    private readonly admin: ExportOrdersAdminService
  ) {}

  @Get()
  @ApiOperation({ summary: 'Manufacturer list of export orders' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, type: String })
  async list(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('status') status?: string
  ) {
    const data = await this.exportOrders.listForActor({
      role: 'business',
      page,
      limit,
      status,
    });
    return { success: true, data };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Manufacturer export order detail' })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 200, description: 'Export order detail' })
  @ApiResponse({ status: 403, description: 'Caller does not own this order' })
  @ApiResponse({ status: 404, description: 'Export order not found' })
  async detail(@Param('id') id: string) {
    const data = await this.exportOrders.getByIdForActor(id, 'business');
    return { success: true, data };
  }

  @Post(':id/confirm-quote')
  @ApiOperation({ summary: 'Confirm manufacturer quote / lead time' })
  async confirm(@Param('id') id: string, @Body() dto: ManufacturerConfirmDto) {
    const data = await this.fulfillment.manufacturerConfirm(id, dto);
    return { success: true, data };
  }

  @Post(':id/mark-ready')
  @ApiOperation({ summary: 'Mark products ready for balance' })
  async markReady(@Param('id') id: string) {
    const data = await this.fulfillment.markReady(id);
    return { success: true, data };
  }

  @Post(':id/review')
  @ApiOperation({
    summary: 'Seller: approve / request changes / reject its own export order',
  })
  @ApiResponse({ status: 403, description: 'Caller does not own this order' })
  async review(@Param('id') id: string, @Body() dto: AdminReviewDto) {
    const data = await this.admin.review(id, dto, 'business');
    return { success: true, data };
  }

  @Post(':id/manufacturer-quote')
  @ApiOperation({ summary: 'Seller: attach manufacturer quote' })
  @ApiResponse({ status: 403, description: 'Caller does not own this order' })
  async mfrQuote(
    @Param('id') id: string,
    @Body() dto: AttachManufacturerQuoteDto
  ) {
    const data = await this.admin.attachManufacturerQuote(id, dto, 'business');
    return { success: true, data };
  }

  @Post(':id/proforma')
  @ApiOperation({ summary: 'Seller: enter prices and issue proforma' })
  @ApiResponse({ status: 403, description: 'Caller does not own this order' })
  async proforma(@Param('id') id: string, @Body() dto: IssueProformaDto) {
    const data = await this.admin.issueProforma(id, dto, 'business');
    return { success: true, data };
  }

  @Post(':id/ship')
  @ApiOperation({
    summary: 'Seller: record shipment (requires supplier balance paid)',
  })
  @ApiResponse({ status: 403, description: 'Caller does not own this order' })
  async ship(@Param('id') id: string, @Body() dto: RecordShipmentDto) {
    const data = await this.fulfillment.ship(id, dto, 'business');
    return { success: true, data };
  }
}
