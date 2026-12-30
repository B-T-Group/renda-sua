import { Global, Module } from '@nestjs/common';
import { CatalogIndexService } from './catalog-index/catalog-index.service';
import { GoogleModule } from '../google/google.module';
import { EmbeddingsModule } from '../embeddings/embeddings.module';
import { HasuraModule } from '../hasura/hasura.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RbacModule } from '../rbac/rbac.module';
import { InventoryItemsController } from './inventory-items.controller';
import { ItemVariantsModule } from '../item-variants/item-variants.module';
import { CatalogSyncService } from './catalog-index/catalog-sync.service';
import { DiscoveryRecoveryService } from './discovery/discovery-recovery.service';
import { DiscoverySignalsService } from './discovery/discovery-signals.service';
import { MerchantPreviewController } from './merchant-preview/merchant-preview.controller';
import { MerchantPreviewService } from './merchant-preview/merchant-preview.service';
import { InventoryItemsService } from './inventory-items.service';
import { StockAvailabilityController } from './stock-availability.controller';
import { StockAvailabilityService } from './stock-availability.service';
import { StoreBrowseContextService } from './store-browse-context.service';
import { DeliveryConfigModule } from '../delivery-configs/delivery-configs.module';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';

@Global()
@Module({
  imports: [
    HasuraModule,
    GoogleModule,
    EmbeddingsModule,
    RbacModule,
    NotificationsModule,
    ItemVariantsModule,
    DeliveryConfigModule,
  ],
  controllers: [InventoryItemsController, StockAvailabilityController, MerchantPreviewController],
  providers: [
    InventoryItemsService,
    MerchantPreviewService,
    CatalogIndexService,
    StockAvailabilityService,
    DiscoverySignalsService,
    CatalogSyncService,
    DiscoveryRecoveryService,
    StoreBrowseContextService,
    // Stateless (Hasura + config); provided here to avoid importing the Stripe module graph.
    PaymentRoutingService,
  ],
  exports: [InventoryItemsService, StockAvailabilityService],
})
export class InventoryItemsModule {}
