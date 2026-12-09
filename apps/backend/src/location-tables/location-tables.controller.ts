import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { LocationTablesAccessService } from './location-tables-access.service';
import { LocationTablesService } from './location-tables.service';
import type { BulkTablesInput } from './location-tables.util';

type TableBody = { name?: unknown; zone?: unknown; seats?: unknown };

/**
 * Eat-in tables of one location. Owner, or a delegate of the same location
 * (X-Active-Delegation) with delegation.orders.read (list) or
 * delegation.orders.manage (writes).
 */
@ApiTags('location-tables')
@Controller('business-locations/:locationId/tables')
@ApiBearerAuth()
export class LocationTablesController {
  constructor(
    private readonly service: LocationTablesService,
    private readonly access: LocationTablesAccessService
  ) {}

  @Get()
  @ApiOperation({ summary: 'Active tables in order, each with its open eat-in orders' })
  @ApiParam({ name: 'locationId' })
  async list(@Param('locationId') locationId: string) {
    await this.access.resolve(locationId, 'read');
    return { success: true, ...(await this.service.list(locationId)) };
  }

  @Post()
  @ApiOperation({ summary: 'Add one table' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', maxLength: 40 },
        zone: { type: 'string', nullable: true, maxLength: 30 },
        seats: { type: 'integer', nullable: true, minimum: 1, maximum: 50 },
      },
    },
  })
  @ApiResponse({ status: 409, description: 'TABLE_NAME_TAKEN' })
  async create(@Param('locationId') locationId: string, @Body() body: TableBody) {
    const actor = await this.access.resolve(locationId, 'manage');
    return { success: true, ...(await this.service.create(actor, body)) };
  }

  @Post('bulk')
  @ApiOperation({
    summary: 'Add a numbered range of tables (prefix + from–to), skipping names already used',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['from', 'to'],
      properties: {
        prefix: { type: 'string', example: 'T' },
        from: { type: 'integer', minimum: 0, example: 1 },
        to: { type: 'integer', maximum: 9999, example: 12 },
        zone: { type: 'string', nullable: true, maxLength: 30 },
        seats: { type: 'integer', nullable: true, minimum: 1, maximum: 50 },
      },
    },
  })
  async bulkCreate(@Param('locationId') locationId: string, @Body() body: BulkTablesInput) {
    const actor = await this.access.resolve(locationId, 'manage');
    return { success: true, ...(await this.service.bulkCreate(actor, body)) };
  }

  @Put('order')
  @ApiOperation({ summary: 'Reorder: every active table id once, in the new order' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['table_ids'],
      properties: { table_ids: { type: 'array', items: { type: 'string', format: 'uuid' } } },
    },
  })
  async reorder(
    @Param('locationId') locationId: string,
    @Body() body: { table_ids?: unknown }
  ) {
    const actor = await this.access.resolve(locationId, 'manage');
    return { success: true, ...(await this.service.reorder(actor, body?.table_ids)) };
  }

  @Patch(':tableId')
  @ApiOperation({ summary: 'Rename a table or change its zone or seats' })
  async update(
    @Param('locationId') locationId: string,
    @Param('tableId') tableId: string,
    @Body() body: TableBody
  ) {
    const actor = await this.access.resolve(locationId, 'manage');
    return { success: true, ...(await this.service.update(actor, tableId, body)) };
  }

  @Delete(':tableId')
  @ApiOperation({ summary: 'Archive a table (past orders keep the name they were given)' })
  async archive(@Param('locationId') locationId: string, @Param('tableId') tableId: string) {
    const actor = await this.access.resolve(locationId, 'manage');
    return { success: true, ...(await this.service.archive(actor, tableId)) };
  }
}
