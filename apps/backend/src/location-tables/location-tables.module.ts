import { Module } from '@nestjs/common';
import { DelegationsModule } from '../delegations/delegations.module';
import { HasuraModule } from '../hasura/hasura.module';
import { LocationTablesAccessService } from './location-tables-access.service';
import { LocationTablesController } from './location-tables.controller';
import { LocationTablesService } from './location-tables.service';

@Module({
  imports: [HasuraModule, DelegationsModule],
  controllers: [LocationTablesController],
  providers: [LocationTablesService, LocationTablesAccessService],
  exports: [LocationTablesService, LocationTablesAccessService],
})
export class LocationTablesModule {}
