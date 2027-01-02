import { Module, forwardRef } from '@nestjs/common';
import { AgentContractsModule } from '../agent-contracts/agent-contracts.module';
import { AdminModule } from '../admin/admin.module';
import { AgentsModule } from '../agents/agents.module';
import { CommerceIntegrationsModule } from '../commerce-integrations/commerce-integrations.module';
import { CommissionsModule } from '../commissions/commissions.module';
import { DeliveryAvailabilityModule } from '../delivery-availability/delivery-availability.module';
import { DeliveryConfigModule } from '../delivery-configs/delivery-configs.module';
import { DedicatedCoverageModule } from '../dedicated-agents/dedicated-coverage.module';
import { DeliveryModule } from '../delivery/delivery.module';
import { LocationsModule } from '../locations/locations.module';
import { GoogleModule } from '../google/google.module';
import { LoyaltyModule } from '../loyalty/loyalty.module';
import { PaymentProgramsModule } from '../payment-programs/payment-programs.module';
import { PaymentMethodFeesModule } from '../payment-method-fees/payment-method-fees.module';
import { MessagingModule } from '../messaging/messaging.module';
import { MetaConversionsModule } from '../meta-conversions/meta-conversions.module';
import { MerchantLifecycleModule } from '../merchant-lifecycle/merchant-lifecycle.module';
import { MobilePaymentPhonesModule } from '../mobile-payment-phones/mobile-payment-phones.module';
import { RepresentativeCompensationModule } from '../representative-compensation/representative-compensation.module';
import { CreditsModule } from '../credits/credits.module';
import { FoodModule } from '../food/food.module';
import { PdfModule } from '../pdf/pdf.module';
import { RbacModule } from '../rbac/rbac.module';
import { RecipientsModule } from '../recipients/recipients.module';
import { SiteEventsModule } from '../site-events/site-events.module';
import { StripePaymentsModule } from '../stripe-payments/stripe-payments.module';
import { StripeTaxModule } from '../stripe-tax/stripe-tax.module';
import { StripeAuthReconcilerService } from '../stripe-payments/stripe-auth-reconciler.service';
import { CancellationPolicyService } from './cancellation-policy.service';
import { CheckoutPreflightService } from './checkout-preflight.service';
import { CashAtPickupService } from './cash-at-pickup.service';
import { AgentCashLedgerService } from './agent-cash-ledger.service';
import { AgentCashReimbursementsService } from '../agent-cash-reimbursements/agent-cash-reimbursements.service';
import { CashAtDeliveryAdminController } from './cash-at-delivery-admin.controller';
import { CashAtDeliveryAgentController } from './cash-at-delivery-agent.controller';
import { FailedDeliveriesController } from './failed-deliveries.controller';
import { AdminFailedDeliveriesController } from './admin-failed-deliveries.controller';
import { FailedDeliveriesService } from './failed-deliveries.service';
import { FailedDeliveryReturnsController } from './failed-delivery-returns.controller';
import { FailedDeliveryReturnsService } from './failed-delivery-returns.service';
import { FailedDeliveryReturnsCronService } from './failed-delivery-returns-cron.service';
import { FailedPickupsController } from './failed-pickups.controller';
import { FailedPickupsService } from './failed-pickups.service';
import { BusinessAvailabilityController } from './business-availability.controller';
import { OrderAcceptanceInternalController } from './order-acceptance-internal.controller';
import { OrderAcceptanceService } from './order-acceptance.service';
import { OrderMarkReadyInternalController } from './order-mark-ready-internal.controller';
import { OrderMarkReadyService } from './order-mark-ready.service';
import { FulfillmentPromiseService } from './fulfillment-promise.service';
import { OrderDispatchInternalController } from './order-dispatch-internal.controller';
import { OrderEventsService } from './order-events.service';
import { OrderNotificationsInternalController } from './order-notifications-internal.controller';
import { OrderOffersService } from './order-offers.service';
import { DedicatedDispatchService } from './dedicated-dispatch.service';
import { DedicatedSlotReminderService } from './dedicated-slot-reminder.service';
import { DedicatedHeadsUpService } from './dedicated-heads-up.service';
import { DesignatedFirstService } from './designated-first.service';
import { DedicatedHeadsUpController } from './dedicated-heads-up.controller';
import { DEDICATED_ORDER_CLAIMER } from './dedicated-claim.port';
import { OrderPaymentCallbackHandler } from './order-payment-callback.handler';
import { OrderPickupAnalyticsService } from './order-pickup-analytics.service';
import { OrderPickupMonitorService } from './order-pickup-monitor.service';
import { OrderQueueService } from './order-queue.service';
import { OrderReassignmentService } from './order-reassignment.service';
import { OrderStatusService } from './order-status.service';
import { OrderCleanupCronService } from './order-cleanup-cron.service';
import { OrderSettlementRetryService } from './order-settlement-retry.service';
import { UnpaidPayAfterSweeperService } from './unpaid-pay-after-sweeper.service';
import { OrderCleanupInternalController } from './order-cleanup-internal.controller';
import { OrderCleanupService } from './order-cleanup.service';
import { StorePickupReminderCronService } from './store-pickup-reminder-cron.service';
import { StorePickupReminderService } from './store-pickup-reminder.service';
import { OrderDeliveryOverdueCronService } from './order-delivery-overdue-cron.service';
import { OrderDeliveryOverdueService } from './order-delivery-overdue.service';
import { OrderReadyReminderCronService } from './order-ready-reminder-cron.service';
import { OrderReadyReminderService } from './order-ready-reminder.service';
import { OrderSystemJobsService } from './order-system-jobs.service';
import { AdminPickupOpsController } from './admin-pickup-ops.controller';
import { AdminOrdersController } from './admin-orders.controller';
import { AdminDeliveryDisputesController } from '../client-confirm-delivery/admin-delivery-disputes.controller';
import { AdminDeliveryDisputesService } from '../client-confirm-delivery/admin-delivery-disputes.service';
import { AdminOrdersService } from './admin-orders.service';
import { AdminOrderContactService } from './admin-order-contact.service';
import { OrdersController } from './orders.controller';
import { OrderReorderService } from './order-reorder.service';
import { OrdersService } from './orders.service';
import { BusinessOrderSalesService } from './business-order-sales.service';
import { OrderRiskService } from './order-risk.service';
import { OrderRiskAlertService } from './order-risk-alert.service';
import { OrderRiskConfigService } from './order-risk-config.service';
import { OrderRiskContextService } from './order-risk-context.service';
import { OrderRiskIncidentsService } from './order-risk-incidents.service';
import { OrderRiskMonitorService } from './order-risk-monitor.service';
import { PickupProgressService } from './pickup-progress.service';
import { RefundsModule } from './refunds.module';
import { WaitAndExecuteScheduleService } from './wait-and-execute-schedule.service';
import { WhatsAppOrderActionService } from './whatsapp-order-action.service';
import { WhatsAppRecipientCompleteService } from './whatsapp-recipient-complete.service';
import { DepositCalculationService } from './deposit-calculation.service';
import { ServiceFeeService } from './service-fee.service';
import { DepositLedgerService } from './deposit-ledger.service';
import { DepositRefundService } from './deposit-refund.service';
import { CookedFoodPickupFlowService } from './cooked-food-pickup-flow.service';
import { ItemConversationsModule } from '../item-conversations/item-conversations.module';
import { ItemVariantsModule } from '../item-variants/item-variants.module';
import { SupportModule } from '../support/support.module';
import { ClientConfirmDeliveryService } from '../client-confirm-delivery/client-confirm-delivery.service';
import { ClientConfirmDeliveryCronService } from '../client-confirm-delivery/client-confirm-delivery.cron';
import { ClientConfirmDeliveryRepository } from '../client-confirm-delivery/client-confirm-delivery.repository';
import { ClientConfirmMarketConfigService } from '../client-confirm-delivery/client-confirm-market-config.service';
import { DeliveryConfirmNotifier } from '../client-confirm-delivery/delivery-confirm-notifier';

@Module({
  imports: [
    // Lazy require avoids TDZ with OrdersModule <-> NotificationsModule cycle.
    forwardRef(
      () => require('../notifications/notifications.module').NotificationsModule
    ),
    MessagingModule,
    LoyaltyModule,
    forwardRef(() => PaymentProgramsModule),
    PaymentMethodFeesModule,
    AdminModule,
    ItemConversationsModule,
    AgentsModule,
    DeliveryModule,
    DeliveryAvailabilityModule,
    // #594: preflight covered slots + order-create coverage flag check.
    DedicatedCoverageModule,
    AgentContractsModule,
    DeliveryConfigModule,
    CommissionsModule,
    PdfModule,
    SiteEventsModule,
    StripePaymentsModule,
    StripeTaxModule,
    RefundsModule,
    LocationsModule,
    GoogleModule,
    RbacModule,
    RecipientsModule,
    CommerceIntegrationsModule,
    MetaConversionsModule,
    MerchantLifecycleModule,
    MobilePaymentPhonesModule,
    RepresentativeCompensationModule,
    CreditsModule,
    FoodModule,
    ItemVariantsModule,
    SupportModule,
  ],
  controllers: [
    DedicatedHeadsUpController,
    OrdersController,
    CashAtDeliveryAdminController,
    CashAtDeliveryAgentController,
    AdminPickupOpsController,
    AdminOrdersController,
    AdminDeliveryDisputesController,
    FailedDeliveriesController,
    AdminFailedDeliveriesController,
    FailedDeliveryReturnsController,
    FailedPickupsController,
    OrderNotificationsInternalController,
    OrderAcceptanceInternalController,
    OrderMarkReadyInternalController,
    OrderDispatchInternalController,
    OrderCleanupInternalController,
    BusinessAvailabilityController,
  ],
  providers: [
    OrdersService,
    BusinessOrderSalesService,
    OrderReorderService,
    OrderStatusService,
    OrderRiskService,
    OrderRiskConfigService,
    OrderRiskContextService,
    OrderRiskIncidentsService,
    OrderRiskAlertService,
    OrderRiskMonitorService,
    OrderQueueService,
    OrderOffersService,
    DedicatedDispatchService,
    DedicatedSlotReminderService,
    DedicatedHeadsUpService,
    DesignatedFirstService,
    { provide: DEDICATED_ORDER_CLAIMER, useExisting: OrdersService },
    WaitAndExecuteScheduleService,
    FailedDeliveriesService,
    FailedDeliveryReturnsService,
    FailedDeliveryReturnsCronService,
    FailedPickupsService,
    OrderPaymentCallbackHandler,
    CheckoutPreflightService,
    CashAtPickupService,
    AgentCashLedgerService,
    AgentCashReimbursementsService,
    CancellationPolicyService,
    OrderCleanupService,
    OrderCleanupCronService,
    OrderSettlementRetryService,
    UnpaidPayAfterSweeperService,
    StorePickupReminderService,
    StorePickupReminderCronService,
    OrderReadyReminderService,
    OrderReadyReminderCronService,
    OrderDeliveryOverdueService,
    OrderDeliveryOverdueCronService,
    OrderSystemJobsService,
    OrderAcceptanceService,
    OrderMarkReadyService,
    FulfillmentPromiseService,
    OrderEventsService,
    PickupProgressService,
    OrderReassignmentService,
    OrderPickupMonitorService,
    OrderPickupAnalyticsService,
    StripeAuthReconcilerService,
    AdminOrderContactService,
    AdminOrdersService,
    WhatsAppOrderActionService,
    WhatsAppRecipientCompleteService,
    ClientConfirmDeliveryService,
    ClientConfirmDeliveryCronService,
    ClientConfirmDeliveryRepository,
    ClientConfirmMarketConfigService,
    AdminDeliveryDisputesService,
    DeliveryConfirmNotifier,
    DepositCalculationService,
    ServiceFeeService,
    DepositLedgerService,
    DepositRefundService,
    CookedFoodPickupFlowService,
  ],
  exports: [
    CashAtPickupService,
    OrdersService,
    BusinessOrderSalesService,
    OrderStatusService,
    OrderPaymentCallbackHandler,
    CancellationPolicyService,
    RefundsModule,
    OrderCleanupService,
    OrderSystemJobsService,
    OrderAcceptanceService,
    FulfillmentPromiseService,
    OrderEventsService,
    OrderPickupMonitorService,
    OrderReassignmentService,
    OrderPickupAnalyticsService,
    OrderRiskIncidentsService,
    OrderRiskMonitorService,
    FailedDeliveriesService,
    FailedPickupsService,
    WhatsAppOrderActionService,
    WhatsAppRecipientCompleteService,
    ClientConfirmDeliveryService,
    DepositCalculationService,
    DepositLedgerService,
    DepositRefundService,
    CookedFoodPickupFlowService,
  ],
})
export class OrdersModule {}
