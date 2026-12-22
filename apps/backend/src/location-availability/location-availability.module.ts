import { Module } from '@nestjs/common';
import { LocationTablesModule } from '../location-tables/location-tables.module';
import { OrdersModule } from '../orders/orders.module';
import { LocationAvailabilityController } from './location-availability.controller';

@Module({
  imports: [OrdersModule, LocationTablesModule],
  controllers: [LocationAvailabilityController],
})
export class LocationAvailabilityModule {}
