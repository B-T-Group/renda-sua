import { Body, Controller, Get, HttpException, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { LocationTablesAccessService } from '../location-tables/location-tables-access.service';
import { OrderAcceptanceService } from '../orders/order-acceptance.service';

const PAUSE_DURATIONS = ['15m', '1h', 'until_tomorrow', 'indefinite'] as const;
type PauseDuration = (typeof PAUSE_DURATIONS)[number];

/**
 * Per-location order pause. Owner, or a delegate of the same location
 * with delegation.orders.read (status) or delegation.orders.manage (pause/resume).
 * A local resume never overrides a business-wide pause.
 */
@ApiTags('location-availability')
@Controller('business-locations/:locationId/availability')
@ApiBearerAuth()
export class LocationAvailabilityController {
  constructor(
    private readonly acceptance: OrderAcceptanceService,
    private readonly access: LocationTablesAccessService
  ) {}

  @Get()
  @ApiOperation({ summary: 'Location order-pause status' })
  @ApiParam({ name: 'locationId' })
  async status(@Param('locationId') locationId: string) {
    await this.access.resolve(locationId, 'read');
    return { success: true, ...(await this.acceptance.getLocationAvailability(locationId)) };
  }

  @Post('pause')
  @ApiOperation({ summary: 'Pause new orders at this location' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['duration'],
      properties: {
        duration: { type: 'string', enum: [...PAUSE_DURATIONS] },
      },
    },
  })
  async pause(
    @Param('locationId') locationId: string,
    @Body() body: { duration?: string }
  ) {
    await this.access.resolve(locationId, 'manage');
    const duration = body?.duration as PauseDuration | undefined;
    if (!duration || !PAUSE_DURATIONS.includes(duration)) {
      throw new HttpException('Invalid duration', HttpStatus.BAD_REQUEST);
    }
    await this.acceptance.pauseLocation(locationId, duration);
    return { success: true, ...(await this.acceptance.getLocationAvailability(locationId)) };
  }

  @Post('resume')
  @ApiOperation({ summary: 'Resume new orders at this location' })
  async resume(@Param('locationId') locationId: string) {
    await this.access.resolve(locationId, 'manage');
    await this.acceptance.resumeLocation(locationId);
    return { success: true, ...(await this.acceptance.getLocationAvailability(locationId)) };
  }
}
