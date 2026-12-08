import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { DeliverySlotsService } from './delivery-slots.service';
import type {
  CreateDeliveryWindowDto,
  UpdateDeliveryWindowDto,
} from './delivery-windows.service';
import { DeliveryWindowsService } from './delivery-windows.service';

export const DEFAULT_SLOT_RANGE_DAYS = 21;
export const MAX_SLOT_RANGE_DAYS = 31;

/** Real calendar date in YYYY-MM-DD (rejects 2026-02-30). */
export function isValidSlotDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

/** Null when `days` is present but not an integer in 1..MAX_SLOT_RANGE_DAYS. */
export function parseSlotRangeDays(raw?: string): number | null {
  if (raw === undefined || raw === '') return DEFAULT_SLOT_RANGE_DAYS;
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= MAX_SLOT_RANGE_DAYS ? n : null;
}

@ApiTags('Delivery Windows')
@Controller('delivery-windows')
export class DeliveryWindowsController {
  constructor(
    private readonly deliverySlotsService: DeliverySlotsService,
    private readonly deliveryWindowsService: DeliveryWindowsService,
    private readonly hasuraUserService: HasuraUserService
  ) {}

  @Public()
  @Get('slots')
  @ApiOperation({
    summary: 'Get available delivery time slots',
    description:
      'Retrieves available delivery time slots for a specific location and date',
  })
  @ApiQuery({
    name: 'countryCode',
    required: true,
    type: String,
    description: 'Country code (ISO 3166-1 alpha-2)',
    example: 'GA',
  })
  @ApiQuery({
    name: 'stateCode',
    required: true,
    type: String,
    description: 'State/province code',
    example: 'Estuaire',
  })
  @ApiQuery({
    name: 'date',
    required: true,
    type: String,
    description: 'Delivery date in YYYY-MM-DD format',
    example: '2024-01-15',
  })
  @ApiQuery({
    name: 'isFastDelivery',
    required: false,
    type: Boolean,
    description:
      'Whether to get fast delivery slots (2-4h) or standard delivery slots (24-48h)',
    example: false,
  })
  @ApiQuery({
    name: 'businessLocationId',
    required: false,
    type: String,
    description:
      'Business location ID. When provided, slots are additionally filtered to those fully contained within that location\'s operating hours for the requested date.',
    example: 'uuid',
  })
  @ApiResponse({
    status: 200,
    description: 'Available delivery slots retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        slots: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', example: 'uuid' },
              slot_name: { type: 'string', example: 'Morning' },
              slot_type: { type: 'string', example: 'standard' },
              start_time: { type: 'string', example: '08:00' },
              end_time: { type: 'string', example: '12:00' },
              available_capacity: { type: 'number', example: 5 },
              is_available: { type: 'boolean', example: true },
            },
          },
        },
      },
    },
  })
  async getAvailableSlots(
    @Query('countryCode') countryCode: string,
    @Query('stateCode') stateCode: string,
    @Query('date') date: string,
    @Query('isFastDelivery') isFastDelivery?: string,
    @Query('businessLocationId') businessLocationId?: string
  ) {
    try {
      if (!countryCode || !stateCode || !date) {
        throw new HttpException(
          'Country code, state code, and date are required',
          HttpStatus.BAD_REQUEST
        );
      }

      // Validate date format
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(date)) {
        throw new HttpException(
          'Date must be in YYYY-MM-DD format',
          HttpStatus.BAD_REQUEST
        );
      }

      // Parse isFastDelivery from query string (query params come as strings)
      // "true" -> true, "false" -> false, undefined -> false
      const isFastDeliveryBool =
        isFastDelivery === undefined
          ? false
          : isFastDelivery.toLowerCase() === 'true';

      const slots = await this.deliverySlotsService.getAvailableSlots(
        countryCode,
        stateCode,
        date,
        isFastDeliveryBool,
        undefined,
        businessLocationId
      );

      return {
        success: true,
        slots,
        message: 'Available delivery slots retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      const errorMessage = error.message || 'Failed to get available slots';
      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Public()
  @Get('slots/range')
  @ApiOperation({
    summary: 'Get available delivery time slots for a date range',
    description:
      'One call instead of one GET /delivery-windows/slots per day. Returns the slots for `days` consecutive dates from `startDate`, computed with exactly the per-day rules (timezone lead time, location operating hours, enabled pickup slots, capacity). Every date in the range is returned; a date with no slots has an empty list.',
  })
  @ApiQuery({ name: 'countryCode', required: true, type: String, example: 'CM' })
  @ApiQuery({ name: 'stateCode', required: true, type: String, example: 'Littoral' })
  @ApiQuery({
    name: 'startDate',
    required: true,
    type: String,
    description: 'First date, YYYY-MM-DD',
    example: '2026-12-08',
  })
  @ApiQuery({
    name: 'days',
    required: false,
    type: Number,
    description: `Number of consecutive dates, 1 to ${MAX_SLOT_RANGE_DAYS}. Default ${DEFAULT_SLOT_RANGE_DAYS}.`,
    example: 21,
  })
  @ApiQuery({ name: 'isFastDelivery', required: false, type: Boolean })
  @ApiQuery({ name: 'businessLocationId', required: false, type: String })
  @ApiResponse({
    status: 200,
    description: 'Slots for every date in the range',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        days: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              date: { type: 'string', example: '2026-12-08' },
              slots: {
                type: 'array',
                description: 'Same item shape as GET /delivery-windows/slots',
                items: { type: 'object' },
              },
            },
          },
        },
      },
    },
  })
  async getAvailableSlotsForRange(
    @Query('countryCode') countryCode: string,
    @Query('stateCode') stateCode: string,
    @Query('startDate') startDate: string,
    @Query('days') days?: string,
    @Query('isFastDelivery') isFastDelivery?: string,
    @Query('businessLocationId') businessLocationId?: string
  ) {
    if (!countryCode || !stateCode || !startDate) {
      throw new HttpException(
        'Country code, state code, and startDate are required',
        HttpStatus.BAD_REQUEST
      );
    }
    if (!isValidSlotDate(startDate)) {
      throw new HttpException(
        'startDate must be a valid date in YYYY-MM-DD format',
        HttpStatus.BAD_REQUEST
      );
    }
    const dayCount = parseSlotRangeDays(days);
    if (dayCount === null) {
      throw new HttpException(
        `days must be an integer between 1 and ${MAX_SLOT_RANGE_DAYS}`,
        HttpStatus.BAD_REQUEST
      );
    }
    const isFastDeliveryBool =
      isFastDelivery === undefined
        ? false
        : isFastDelivery.toLowerCase() === 'true';
    try {
      const rangeDays =
        await this.deliverySlotsService.getAvailableSlotsForRange(
          countryCode,
          stateCode,
          startDate,
          dayCount,
          isFastDeliveryBool,
          undefined,
          businessLocationId
        );
      return {
        success: true,
        days: rangeDays,
        message: 'Available delivery slots retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        {
          success: false,
          error: error.message || 'Failed to get available slots',
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Public()
  @Get('next-available-day')
  @ApiOperation({
    summary: 'Get next available delivery day',
    description:
      'Retrieves all available delivery slots for the next available day (today or in the future). Returns all available slots for the first day that has available slots.',
  })
  @ApiQuery({
    name: 'countryCode',
    required: true,
    type: String,
    description: 'Country code (ISO 3166-1 alpha-2)',
    example: 'GA',
  })
  @ApiQuery({
    name: 'stateCode',
    required: true,
    type: String,
    description: 'State/province code',
    example: 'Estuaire',
  })
  @ApiQuery({
    name: 'isFastDelivery',
    required: false,
    type: Boolean,
    description:
      'Whether to get fast delivery slots (2-4h) or standard delivery slots (24-48h)',
    example: false,
  })
  @ApiQuery({
    name: 'businessLocationId',
    required: false,
    type: String,
    description:
      'Business location ID. When provided, only days/slots fully contained within that location\'s operating hours are considered.',
    example: 'uuid',
  })
  @ApiResponse({
    status: 200,
    description: 'Next available day retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        date: { type: 'string', example: '2024-01-15' },
        slots: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', example: 'uuid' },
              slot_name: { type: 'string', example: 'Morning' },
              slot_type: { type: 'string', example: 'standard' },
              start_time: { type: 'string', example: '08:00' },
              end_time: { type: 'string', example: '12:00' },
              available_capacity: { type: 'number', example: 5 },
              is_available: { type: 'boolean', example: true },
            },
          },
        },
        message: {
          type: 'string',
          example: 'Next available day retrieved successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'No available slots found',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        message: { type: 'string', example: 'No available slots found' },
      },
    },
  })
  async getNextAvailableDay(
    @Query('countryCode') countryCode: string,
    @Query('stateCode') stateCode: string,
    @Query('isFastDelivery') isFastDelivery?: string,
    @Query('businessLocationId') businessLocationId?: string
  ) {
    try {
      if (!countryCode || !stateCode) {
        throw new HttpException(
          'Country code and state code are required',
          HttpStatus.BAD_REQUEST
        );
      }

      // Parse isFastDelivery from query string (query params come as strings)
      // "true" -> true, "false" -> false, undefined -> false
      const isFastDeliveryBool =
        isFastDelivery === undefined
          ? false
          : isFastDelivery.toLowerCase() === 'true';

      const result = await this.deliverySlotsService.getNextAvailableDay(
        countryCode,
        stateCode,
        isFastDeliveryBool,
        businessLocationId
      );

      if (!result) {
        return {
          success: false,
          message: 'No available slots found',
        };
      }

      return {
        success: true,
        date: result.date,
        slots: result.slots,
        message: 'Next available day retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      const errorMessage = error.message || 'Failed to get next available day';
      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Post()
  @ApiOperation({
    summary: 'Create delivery time window',
    description: 'Creates a delivery time window for an order',
  })
  @ApiBody({
    description: 'Delivery window creation data',
    schema: {
      type: 'object',
      properties: {
        order_id: { type: 'string', example: 'uuid' },
        slot_id: { type: 'string', example: 'uuid' },
        preferred_date: { type: 'string', example: '2024-01-15' },
        special_instructions: {
          type: 'string',
          example: 'Leave at front door',
        },
      },
      required: ['order_id', 'slot_id', 'preferred_date'],
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Delivery window created successfully',
  })
  async createDeliveryWindow(@Body() data: CreateDeliveryWindowDto) {
    try {
      const deliveryWindow =
        await this.deliveryWindowsService.createDeliveryWindow(data);

      return {
        success: true,
        deliveryWindow,
        message: 'Delivery window created successfully',
      };
    } catch (error: any) {
      const errorMessage = error.message || 'Failed to create delivery window';
      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get('order/:orderId')
  @ApiOperation({
    summary: 'Get delivery window by order ID',
    description: 'Retrieves delivery time window details for a specific order',
  })
  @ApiParam({
    name: 'orderId',
    required: true,
    type: String,
    description: 'Order ID',
    example: 'uuid',
  })
  @ApiResponse({
    status: 200,
    description: 'Delivery window retrieved successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Delivery window not found',
  })
  async getDeliveryWindowByOrder(@Param('orderId') orderId: string) {
    try {
      const deliveryWindow =
        await this.deliveryWindowsService.getDeliveryWindow(orderId);

      if (!deliveryWindow) {
        throw new HttpException(
          'Delivery window not found',
          HttpStatus.NOT_FOUND
        );
      }

      return {
        success: true,
        deliveryWindow,
        message: 'Delivery window retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      const errorMessage = error.message || 'Failed to get delivery window';
      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Patch(':orderId')
  @ApiOperation({
    summary: 'Update delivery window',
    description: 'Updates an existing delivery time window',
  })
  @ApiParam({
    name: 'orderId',
    required: true,
    type: String,
    description: 'Order ID',
    example: 'uuid',
  })
  @ApiBody({
    description: 'Delivery window update data',
    schema: {
      type: 'object',
      properties: {
        slot_id: { type: 'string', example: 'uuid' },
        preferred_date: { type: 'string', example: '2024-01-15' },
        special_instructions: {
          type: 'string',
          example: 'Leave at front door',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Delivery window updated successfully',
  })
  async updateDeliveryWindow(
    @Param('orderId') orderId: string,
    @Body() data: UpdateDeliveryWindowDto
  ) {
    try {
      const deliveryWindow =
        await this.deliveryWindowsService.updateDeliveryWindow(orderId, data);

      return {
        success: true,
        deliveryWindow,
        message: 'Delivery window updated successfully',
      };
    } catch (error: any) {
      const errorMessage = error.message || 'Failed to update delivery window';
      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Post(':orderId/confirm')
  @ApiOperation({
    summary: 'Confirm delivery window',
    description: 'Confirms a delivery time window (business only)',
  })
  @ApiParam({
    name: 'orderId',
    required: true,
    type: String,
    description: 'Order ID',
    example: 'uuid',
  })
  @ApiResponse({
    status: 200,
    description: 'Delivery window confirmed successfully',
  })
  async confirmDeliveryWindow(@Param('orderId') orderId: string) {
    try {
      // #594 DEV QA N3: confirmed_by is a uuid FK to users; the old 'system'
      // placeholder made every call a 500 ("Invalid identifier"). It is now the
      // caller, who must own the order's business (it was also unchecked).
      const user = await this.hasuraUserService.getUser();
      const deliveryWindow =
        await this.deliveryWindowsService.confirmDeliveryWindowAsBusiness(
          orderId,
          user.id
        );

      return {
        success: true,
        deliveryWindow,
        message: 'Delivery window confirmed successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      const errorMessage = error.message || 'Failed to confirm delivery window';
      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Delete(':orderId')
  @ApiOperation({
    summary: 'Delete delivery window',
    description: 'Deletes a delivery time window',
  })
  @ApiParam({
    name: 'orderId',
    required: true,
    type: String,
    description: 'Order ID',
    example: 'uuid',
  })
  @ApiResponse({
    status: 200,
    description: 'Delivery window deleted successfully',
  })
  async deleteDeliveryWindow(@Param('orderId') orderId: string) {
    try {
      await this.deliveryWindowsService.deleteDeliveryWindow(orderId);

      return {
        success: true,
        message: 'Delivery window deleted successfully',
      };
    } catch (error: any) {
      const errorMessage = error.message || 'Failed to delete delivery window';
      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }
}
