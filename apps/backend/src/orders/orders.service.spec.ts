jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

jest.mock('../common/utils/money-alert.util', () => ({
  reportMoneyAnomaly: jest.fn(),
}));

import { HttpException, HttpStatus } from '@nestjs/common';
import { reportMoneyAnomaly } from '../common/utils/money-alert.util';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { AgentHoldService } from '../agents/agent-hold.service';
import { AccountsService } from '../accounts/accounts.service';
import { AddressesService } from '../addresses/addresses.service';
import { CommissionsService } from '../commissions/commissions.service';
import type { Configuration } from '../config/configuration';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { DeliveryWindowsService } from '../delivery/delivery-windows.service';
import { GoogleDistanceService } from '../google/google-distance.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { MobilePaymentsDatabaseService } from '../mobile-payments/mobile-payments-database.service';
import { MobilePaymentsService } from '../mobile-payments/mobile-payments.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OrderRecipientNotificationsService } from '../notifications/order-recipient-notifications.service';
import { FxEstimateService } from '../diaspora/fx-estimate.service';
import { PdfService } from '../pdf/pdf.service';
import { DeliveryPinService } from '../delivery-pin/delivery-pin.service';
import { DeliveryPinShareService } from '../messaging/structured/delivery-pin-share.service';
import { OrderQueueService } from './order-queue.service';
import { OrderRefundsService } from './order-refunds.service';
import { OrderStatusService } from './order-status.service';
import { OrdersService } from './orders.service';
import { CashAtPickupService as CashPickupServiceForPhoneTest } from './cash-at-pickup.service';
import { WaitAndExecuteScheduleService } from './wait-and-execute-schedule.service';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { StripeCaptureService } from '../stripe-payments/stripe-capture.service';
import { StripeCheckoutService } from '../stripe-payments/stripe-checkout.service';
import { StripeTaxCalculationService } from '../stripe-tax/stripe-tax-calculation.service';
import { StripeTaxCheckoutBuilderService } from '../stripe-tax/stripe-tax-checkout-builder.service';
import { RbacService } from '../rbac/rbac.service';
import { CancellationPolicyService } from './cancellation-policy.service';
import { OrderOffersService } from './order-offers.service';
import { OrderSystemJobsService } from './order-system-jobs.service';
import { OrderAcceptanceService } from './order-acceptance.service';
import { OrderEventsService } from './order-events.service';
import { OrderPickupMonitorService } from './order-pickup-monitor.service';
import { OrderReassignmentService } from './order-reassignment.service';
import { LocationsService } from '../locations/locations.service';
import { DeliveryAvailabilityService } from '../delivery-availability/delivery-availability.service';
import { DepositCalculationService } from './deposit-calculation.service';
import { clientUnitPrice } from '../order-pricing/order-pricing.util';

describe('OrdersService', () => {
  let service: OrdersService;
  let module: TestingModule;
  let hasuraUserService: jest.Mocked<HasuraUserService>;
  let hasuraSystemService: jest.Mocked<HasuraSystemService>;
  let configService: jest.Mocked<ConfigService<Configuration>>;
  let agentHoldService: jest.Mocked<AgentHoldService>;
  let accountsService: jest.Mocked<any>;
  let orderStatusService: jest.Mocked<any>;
  let stripeCaptureService: jest.Mocked<StripeCaptureService>;

  const mockUser = {
    id: 'user-123',
    email: 'john.doe@example.com',
    first_name: 'John',
    last_name: 'Doe',
    user_type_id: 'business',
    active_persona: 'business',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    business: { id: 'business-123', user_id: 'user-123' },
    agent: null,
  } as any;

  const mockAgentUser = {
    id: 'agent-123',
    email: 'jane.smith@example.com',
    first_name: 'Jane',
    last_name: 'Smith',
    user_type_id: 'agent',
    active_persona: 'agent',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    business: null,
    agent: { id: 'agent-123', user_id: 'agent-123' },
  } as any;

  const mockClientUser = {
    id: 'client-456',
    email: 'client@example.com',
    phone_number: '+237670000000',
    first_name: 'Client',
    last_name: 'User',
    user_type_id: 'client',
    active_persona: 'client',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    business: null,
    client: { id: 'client-123', user_id: 'client-456' },
    agent: null,
  } as any;

  const mockOrder = {
    id: 'order-123',
    order_number: 'ORD-20241201-000001',
    current_status: 'pending',
    total_amount: 100.0,
    currency: 'USD',
    business: { user_id: 'user-123' },
    client_id: 'client-123',
    assigned_agent_id: null,
    assigned_agent: null,
  };

  const shippingInventoryFixture = () => ({
    id: 'inventory-123',
    computed_available_quantity: 10,
    selling_price: 25,
    is_active: true,
    business_location_id: 'location-123',
    item_variant_id: null,
    variant_price_overrides: [],
    item_variant: null,
    business_location: {
      business_id: 'business-123',
      is_active: true,
      operating_hours: null,
      mobile_payment_phone: { is_verified: true },
      address: { country: 'CA' },
      business: {
        id: 'business-123',
        can_accept_orders: true,
        user: { id: 'merchant-user-123' },
      },
    },
    item: shippingItemFixture(),
  });

  const shippingItemFixture = () => ({
    id: 'item-123',
    name: 'Shipping item',
    description: 'Ships to the customer',
    moderation_status: "approved",
    pay_on_delivery_enabled: false,
    pay_at_pickup_enabled: false,
    shipping_enabled: true,
    shipping_price: 5,
    shipping_currency: 'CAD',
    currency: 'CAD',
    weight: 1,
    max_order_quantity: null,
    stripe_tax_code_id: null,
    item_variants: [],
  });

  const pickupInventoryFixture = (id = 'inventory-pickup') => ({
    ...shippingInventoryFixture(),
    id,
    selling_price: 10,
    item: {
      ...shippingItemFixture(),
      id: `item-${id}`,
      pay_at_pickup_enabled: true,
      shipping_enabled: false,
    },
  });

  const mockReadyOrder = {
    ...mockOrder,
    current_status: 'ready_for_pickup',
  };

  const mockAgentAccount = {
    id: 'account-123',
    available_balance: 1000.0,
    withheld_balance: 0.0,
    total_balance: 1000.0,
  };

  beforeEach(async () => {
    const mockHasuraUserService = {
      getUser: jest.fn(),
      sessionPersonaContext: jest.fn().mockReturnValue({
        jwtDefaultRole: undefined,
        jwtAllowedRoles: [],
      }),
      updateOrderStatus: jest.fn(),
      executeQuery: jest.fn(),
      executeMutation: jest.fn(),
    };

    const mockHasuraSystemService = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn(),
      getAccount: jest.fn(),
      getAllUserAddresses: jest.fn().mockResolvedValue([
        {
          id: 'address-123',
          address_line_1: '123 Main St',
          city: 'Toronto',
          state: 'ON',
          postal_code: 'M5V 1A1',
          country: 'CA',
        },
      ]),
    };

    const mockConfigService = {
      get: jest.fn(),
    };

    const mockAgentHoldService = {
      getHoldPercentageForAgent: jest.fn().mockResolvedValue(80),
    };

    const mockAccountsService = {
      registerTransaction: jest.fn().mockResolvedValue({ success: true }),
      registerDepositIfNotExists: jest.fn(),
      hasTransactionForReference: jest.fn().mockResolvedValue(false),
    };

    const mockOrderStatusService = {
      updateOrderStatus: jest.fn(),
      creditReferralAfterCompletedDelivery: jest.fn().mockResolvedValue(undefined),
    };

    module = await Test.createTestingModule({
      providers: [
        OrdersService,
        {
          provide: HasuraUserService,
          useValue: mockHasuraUserService,
        },
        {
          provide: HasuraSystemService,
          useValue: mockHasuraSystemService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: AgentHoldService,
          useValue: mockAgentHoldService,
        },
        {
          provide: AccountsService,
          useValue: mockAccountsService,
        },
        {
          provide: OrderStatusService,
          useValue: mockOrderStatusService,
        },
        { provide: GoogleDistanceService, useValue: {} },
        { provide: AddressesService, useValue: {} },
        { provide: MobilePaymentsService, useValue: {
          getProvider: jest.fn(),
          getProviderForCountry: jest.fn().mockReturnValue('mypvit'),
          initiatePayment: jest.fn(),
          validatePaymentRequest: jest.fn().mockResolvedValue(null),
          scheduleMockCallback: jest.fn(),
        } },
        { provide: MobilePaymentsDatabaseService, useValue: {
          hasPendingClaimOrderForOrderNumber: jest.fn().mockResolvedValue(false),
          getOrderNumbersWithPendingClaimOrder: jest.fn().mockResolvedValue([]),
          updateTransaction: jest.fn().mockResolvedValue({}),
        } },
        {
          provide: require('../mobile-payment-phones/mobile-payment-phones.service')
            .MobilePaymentPhonesService,
          useValue: {
            resolveCheckoutPhone: jest.fn().mockResolvedValue(null),
            listForUser: jest.fn().mockResolvedValue([]),
          },
        },
        { provide: NotificationsService, useValue: {} },
        {
          provide: OrderRecipientNotificationsService,
          useValue: {
            notifyStatusChange: jest.fn().mockResolvedValue(undefined),
            notifyDeliveryPin: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: FxEstimateService,
          useValue: {
            estimateFx: jest.fn().mockResolvedValue({ rate: 1.0, fee: 0 }),
          },
        },
        { provide: require('../recipients/recipients.service').RecipientsService, useValue: {} },
        { provide: DeliveryConfigService, useValue: {} },
        { provide: DeliveryWindowsService, useValue: {} },
        { provide: CommissionsService, useValue: {
          getCommissionConfigs: jest.fn().mockResolvedValue({}),
          calculateAgentEarningsSync: jest.fn().mockReturnValue({ delivery_commission: 500 }),
          // Rate 0 keeps these legacy price expectations; net pricing math is in order-pricing.util.spec.
          resolveCheckoutCommission: jest
            .fn()
            .mockResolvedValue({ commissionRateBps: 0, promoApplied: false }),
        } },
        { provide: PdfService, useValue: {} },
        {
          provide: OrderQueueService,
          useValue: { sendOrderCreatedMessage: jest.fn() },
        },
        { provide: WaitAndExecuteScheduleService, useValue: {} },
        {
          provide: DeliveryPinService,
          useValue: {
            getPinForClient: jest.fn().mockResolvedValue('1234'),
            generatePin: jest.fn().mockReturnValue('1234'),
            hashPin: jest.fn().mockReturnValue('hash'),
            isLegacyHash: jest.fn().mockReturnValue(false),
            setPinForClient: jest.fn(),
          },
        },
        {
          provide: DeliveryPinShareService,
          useValue: {
            resolvePinForCompletion: jest.fn(),
            markPinConsumed: jest.fn(),
          },
        },
        {
          provide: OrderRefundsService,
          useValue: {
            legacyDirectFullRefund: jest.fn().mockRejectedValue(
              new HttpException(
                'Direct refunds via this endpoint are disabled. Clients should submit a refund request; admins should use POST /admin/refunds/force.',
                HttpStatus.GONE
              )
            ),
          },
        },
        { provide: LoyaltyService, useValue: {} },
        {
          provide: PaymentRoutingService,
          useValue: {
            resolveRailForBusiness: jest.fn(),
            resolveRailForUser: jest.fn(),
            resolveOrderRail: jest.fn().mockResolvedValue({
              rail: 'mobile_money',
              isDiaspora: false,
            }),
            getUserCountryCode: jest.fn().mockResolvedValue('CM'),
            getBusinessCountryCode: jest.fn().mockResolvedValue('CM'),
            resolveTrustedPayerCountry: jest.fn().mockResolvedValue('CM'),
          },
        },
        { provide: StripeCheckoutService, useValue: {} },
        {
          provide: StripeCaptureService,
          useValue: {
            captureOrderPaymentIntent: jest.fn(),
            creditWalletForCapturedOrder: jest.fn(),
            cancelOrderPaymentIntent: jest.fn().mockResolvedValue({
              success: true,
            }),
          },
        },
        {
          provide: require('../stripe-payments/stripe-refund.service').StripeRefundService,
          useValue: {},
        },
        {
          provide: StripeTaxCheckoutBuilderService,
          useValue: {
            isTaxEnabledForCountry: jest.fn().mockReturnValue(false),
            normalizeCountryCode: jest.fn((c: string) => c),
          },
        },
        { provide: StripeTaxCalculationService, useValue: {} },
        {
          provide: OrderOffersService,
          useValue: {
            handleOrderAssigned: jest.fn(),
            getOfferDetailsForAgent: jest.fn(),
            getPendingOfferForAgent: jest.fn(),
            getActiveOfferForAgent: jest.fn(),
            markOfferLost: jest.fn(),
            cancelAllOffers: jest.fn().mockResolvedValue(undefined),
          },
        },
        { provide: CancellationPolicyService, useValue: { getPolicy: jest.fn() } },
        {
          provide: LocationsService,
          useValue: { getLatestAgentLocation: jest.fn().mockResolvedValue(null) },
        },
        { provide: OrderSystemJobsService, useValue: {} },
        {
          provide: require('./order-cleanup.service').OrderCleanupService,
          useValue: {},
        },
        {
          provide: OrderPickupMonitorService,
          useValue: {
            startMonitoring: jest.fn(),
            clearMonitoring: jest.fn(),
            markRecovered: jest.fn(),
            requestExtension: jest.fn(),
            pausePickup: jest.fn(),
            resumePickup: jest.fn(),
          },
        },
        {
          provide: OrderReassignmentService,
          useValue: {
            reportIssueAndRelease: jest.fn(),
            reassignOrder: jest.fn(),
            releaseDedicatedAutoAssignment: jest.fn(),
            afterDroppedDesignatedAssignment: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: OrderEventsService,
          useValue: {
            listForOrder: jest.fn().mockResolvedValue([]),
            recordEvent: jest.fn(),
            recordEventStrict: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: OrderAcceptanceService,
          useValue: {
            assertConfirmableAcceptance: jest.fn(),
            markAccepted: jest.fn(),
            startAcceptanceSla: jest.fn(),
            isBusinessAcceptingOrders: jest.fn().mockResolvedValue(true),
            isLocationAcceptingOrders: jest.fn().mockResolvedValue(true),
            isLocationAcceptingOrders: jest.fn().mockResolvedValue(true),
            isWithinOperatingHours: jest.fn().mockReturnValue(true),
            isSlotWithinOperatingHours: jest.fn().mockReturnValue(true),
            fetchDeliverySlotTimes: jest.fn().mockResolvedValue({
              start_time: '12:00',
              end_time: '13:00',
            }),
            getAcceptanceTimeoutSeconds: jest.fn().mockResolvedValue(300),
            recordMerchantCancelOfPending: jest.fn(),
            getBusinessTiming: jest.fn().mockResolvedValue({
              defaultEstimatedPrepMinutes: 15,
            }),
          },
        },
        {
          provide: require('./fulfillment-promise.service').FulfillmentPromiseService,
          useValue: {
            persistForOrder: jest.fn(),
            reanchorAsapAtReady: jest.fn(),
          },
        },
        {
          provide: require('./order-mark-ready.service').OrderMarkReadyService,
          useValue: { scheduleAfterConfirm: jest.fn() },
        },
        { provide: RbacService, useValue: {} },
        {
          provide: require('../rbac/geo-scope.service').GeoScopeService,
          useValue: { coversOrder: jest.fn().mockResolvedValue(false) },
        },
        {
          provide: DeliveryAvailabilityService,
          useValue: {
            evaluate: jest.fn().mockResolvedValue({
              available: true,
              estimatedDeliveryMinutes: null,
              reason: null,
              ruleId: null,
            }),
          },
        },
        {
          provide: EventEmitter2,
          useValue: { emit: jest.fn() },
        },
        {
          provide: require('../site-events/site-events.service').SiteEventsService,
          useValue: { trackEvent: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: require('../food/food-orders.service').FoodOrdersService,
          useValue: { applyConfirmationUpdates: jest.fn() },
        },
        {
          provide: require('./cooked-food-pickup-flow.service')
            .CookedFoodPickupFlowService,
          useValue: {
            isCookedFoodPickupCohort: jest.fn().mockReturnValue(false),
            isCookedFoodAsapReadyInCohort: jest.fn().mockReturnValue(false),
            isPayAfterMerchantConfirm: jest.fn().mockReturnValue(false),
            normalizeReadyInMinutes: jest.fn((n: number) => n ?? 30),
            writeEstimatedPrepMinutes: jest.fn(),
            clearEstimatedPrepMinutes: jest.fn(),
            clearPromisedReady: jest.fn(),
            enterPreparingAndScheduleReady: jest.fn(),
            scheduleUnpaidCancelAfterConfirm: jest.fn(),
            scheduleAutoMarkReady: jest.fn(),
            remainingReadySeconds: jest.fn().mockReturnValue(1800),
            readySecondsFromEstimatedPrep: jest.fn().mockReturnValue(1800),
            shouldSkipMarkReadyPrompt: jest.fn().mockReturnValue(false),
          },
        },
        {
          provide: require('./service-fee.service').ServiceFeeService,
          useValue: { resolve: jest.fn().mockResolvedValue(0) },
        },
        {
          provide: require('./deposit-calculation.service').DepositCalculationService,
          useValue: {
            calculateItemDeposit: jest.fn().mockReturnValue({
              depositAmount: 0,
              amountDue: 0,
              totalAmount: 0,
              minimumApplied: false,
              percent: null,
              lines: [],
            }),
            isDepositRequired: jest.fn().mockReturnValue(false),
            isDepositCollected: jest.fn(
              (o: any) =>
                (o?.deposit_status === 'paid' || o?.deposit_status === 'applied') &&
                Number(o?.deposit_amount) > 0
            ),
            remainderPaymentAmount: jest.fn((o: any) =>
              (o?.deposit_status === 'paid' || o?.deposit_status === 'applied') &&
              Number(o?.deposit_amount) > 0
                ? Math.max(0, (o.total_amount || 0) - (o.deposit_amount || 0))
                : o?.total_amount || 0
            ),
            isAfterRefundLockPoint: jest.fn().mockReturnValue(false),
          },
        },
        {
          provide: require('./deposit-ledger.service').DepositLedgerService,
          useValue: {
            creditAndHoldDeposit: jest.fn().mockResolvedValue(undefined),
            releaseDepositToAvailable: jest.fn().mockResolvedValue(undefined),
            forfeitDepositToHq: jest.fn().mockResolvedValue(undefined),
            ensureDepositHeld: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: require('./deposit-refund.service').DepositRefundService,
          useValue: {
            refundDeposit: jest.fn().mockResolvedValue({ success: true }),
            forfeitDeposit: jest.fn().mockResolvedValue({ success: true }),
          },
        },
        {
          provide: require('../commerce-integrations/commerce-order-inventory.hook').CommerceOrderInventoryHook,
          useValue: {},
        },
        {
          provide: require('../representative-compensation/representative-compensation.service').RepresentativeCompensationService,
          useValue: {},
        },
        {
          provide: require('../credits/credits.service').CreditsService,
          useValue: {},
        },
        {
          provide: require('../item-variants/variant-inventory.service')
            .VariantInventoryService,
          useValue: {
            ensureForLine: jest.fn(),
            stockForPurchase: jest.fn(),
            retargetLines: jest.fn(),
            seedFromParentStock: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
    hasuraUserService = module.get(HasuraUserService);
    hasuraSystemService = module.get(HasuraSystemService);
    configService = module.get(ConfigService);
    agentHoldService = module.get(AgentHoldService);
    accountsService = module.get(AccountsService);
    orderStatusService = module.get(OrderStatusService);
    stripeCaptureService = module.get(StripeCaptureService);
  });

  describe('createOrder', () => {
    it.each(['draft', 'pending', 'rejected'])(
      'F-M7: rejects createOrder for an item with moderation_status %s before inserting the order',
      async (moderationStatus) => {
        hasuraUserService.getUser.mockResolvedValue(mockClientUser);
        hasuraUserService.sessionPersonaContext.mockReturnValue({
          jwtDefaultRole: 'client',
          jwtAllowedRoles: ['client'],
        });
        hasuraSystemService.getAccount.mockResolvedValue({
          id: 'account-123',
          available_balance: 100,
        } as any);
        (service as any).paymentRoutingService.resolveRailForUser.mockResolvedValue(
          'mobile_money'
        );
        const draftInventory = shippingInventoryFixture();
        (draftInventory as any).item = {
          ...(draftInventory as any).item,
          moderation_status: moderationStatus,
        };
        hasuraSystemService.executeQuery
          .mockResolvedValueOnce({ business_inventory: [draftInventory] })
          .mockResolvedValueOnce({ supported_payment_systems: [] })
          .mockResolvedValueOnce({ item_deals: [] });

        await expect(
          service.createOrder({
            delivery_address_id: 'address-123',
            fulfillment_method: 'shipping',
            payment_timing: 'pay_now',
            phone_number: '+14165550123',
            items: [{ business_inventory_id: 'inventory-123', quantity: 1 }],
          })
        ).rejects.toThrow(/not currently available/);
        expect(hasuraSystemService.executeMutation).not.toHaveBeenCalledWith(
          expect.stringContaining('mutation CreateOrderWithItems'),
          expect.anything()
        );
      }
    );

    it('passes first-order delivery promo defaults for shipping orders', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-123',
        available_balance: 100,
      } as any);
      (service as any).paymentRoutingService.resolveRailForUser.mockResolvedValue(
        'mobile_money'
      );
      jest
        .spyOn(service as any, 'updateReservedQuantities')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'triggerCommerceInventoryCommit')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({ id: 'order-123', order_number: '12345678' });
      jest
        .spyOn(service as any, 'finalizeClientOrderPayment')
        .mockResolvedValue(undefined);

      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({
          business_inventory: [shippingInventoryFixture()],
        })
        .mockResolvedValueOnce({ supported_payment_systems: [] })
        .mockResolvedValueOnce({ item_deals: [] });
      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({
          insert_orders_one: {
            id: 'order-123',
            order_number: '12345678',
            payment_source: 'wallet',
          },
        })
        .mockResolvedValueOnce({ affected_rows: 1 });

      await service.createOrder({
        delivery_address_id: 'address-123',
        fulfillment_method: 'shipping',
        payment_timing: 'pay_now',
        phone_number: '+14165550123',
        items: [{ business_inventory_id: 'inventory-123', quantity: 1 }],
      });

      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation CreateOrderWithItems'),
        expect.objectContaining({
          baseDeliveryFee: 5,
          perKmDeliveryFee: 0,
          firstOrderDeliveryFeePromo: false,
          firstOrderBaseDeliveryDiscountAmount: 0,
        })
      );
    });

    describe('pay_at_pickup is pickup-only', () => {
      function asClient() {
        hasuraUserService.getUser.mockResolvedValue(mockClientUser);
        hasuraUserService.sessionPersonaContext.mockReturnValue({
          jwtDefaultRole: 'client',
          jwtAllowedRoles: ['client'],
        });
      }

      it.each(['delivery', 'shipping'] as const)(
        'rejects fulfillment_method %s with pay_at_pickup instead of silently making it a pickup order',
        async (fulfillmentMethod) => {
          asClient();

          await expect(
            service.createOrder({
              delivery_address_id: 'address-123',
              fulfillment_method: fulfillmentMethod,
              payment_timing: 'pay_at_pickup',
              delivery_window: {
                slot_id: 'slot-1',
                preferred_date: '2026-10-26',
              },
              phone_number: '+237652350000',
              items: [{ business_inventory_id: 'inventory-123', quantity: 1 }],
            })
          ).rejects.toMatchObject({
            status: 400,
            response: expect.objectContaining({
              error: 'PAY_AT_PICKUP_REQUIRES_PICKUP',
            }),
          });
          // Rejected before any lookup, hold or insert.
          expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
          expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
        }
      );

      it('still infers pickup for legacy payloads that omit fulfillment_method', async () => {
        asClient();
        hasuraSystemService.executeQuery.mockResolvedValueOnce({
          business_inventory: [],
        });

        await expect(
          service.createOrder({
            payment_timing: 'pay_at_pickup',
            phone_number: '+237652350000',
            items: [{ business_inventory_id: 'inventory-123', quantity: 1 }],
          })
        ).rejects.not.toMatchObject({
          response: expect.objectContaining({
            error: 'PAY_AT_PICKUP_REQUIRES_PICKUP',
          }),
        });
        // It got past the new guard and went on to load the inventory.
        expect(hasuraSystemService.executeQuery).toHaveBeenCalled();
      });
    });

    async function placePickup(items: Array<{ business_inventory_id: string; quantity: number }>, inventories: any[]) {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-123',
        available_balance: 100,
      } as any);
      jest.spyOn(service as any, 'updateReservedQuantities').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'triggerCommerceInventoryCommit').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'requireOrderDetailsByNumber').mockResolvedValue({
        id: 'order-pickup',
        order_number: '12345678',
      });
      jest.spyOn(service as any, 'finalizeClientOrderPayment').mockResolvedValue(undefined);
      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({ business_inventory: inventories })
        .mockResolvedValueOnce({ supported_payment_systems: [] })
        .mockResolvedValueOnce({ item_deals: [] });
      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({
          insert_orders_one: {
            id: 'order-pickup',
            order_number: '12345678',
            payment_source: 'wallet',
          },
        })
        .mockResolvedValueOnce({ affected_rows: 1 });
      return service.createOrder({
        fulfillment_method: 'pickup',
        payment_timing: 'pay_now',
        phone_number: '+14165550123',
        items,
      });
    }

    it('returns 404 when the delivery address is not in the client address book', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.getAllUserAddresses.mockResolvedValue([
        {
          id: 'address-other',
          address_line_1: '9 Other St',
          city: 'Douala',
          state: 'Littoral',
          postal_code: '00237',
          country: 'CM',
        },
      ] as any);

      await expect(
        service.createOrder({
          delivery_address_id: 'address-missing',
          fulfillment_method: 'delivery',
          items: [{ business_inventory_id: 'inventory-123', quantity: 1 }],
        })
      ).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
        response: {
          statusCode: HttpStatus.NOT_FOUND,
          message: 'Delivery address not found',
          error: 'DELIVERY_ADDRESS_NOT_FOUND',
        },
      });
      expect(hasuraSystemService.getAllUserAddresses).toHaveBeenCalledWith(
        mockClientUser.id,
        'client'
      );
      expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
    });

    it('places a pickup order without a delivery address', async () => {
      await placePickup(
        [{ business_inventory_id: 'inventory-pickup', quantity: 1 }],
        [pickupInventoryFixture()]
      );

      expect(hasuraSystemService.getAllUserAddresses).not.toHaveBeenCalled();
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation CreateOrderWithItems'),
        expect.objectContaining({ deliveryAddressId: null })
      );
    });

    it('places a pickup cart without a delivery address', async () => {
      await placePickup(
        [
          { business_inventory_id: 'inventory-pickup-a', quantity: 1 },
          { business_inventory_id: 'inventory-pickup-b', quantity: 2 },
        ],
        [
          pickupInventoryFixture('inventory-pickup-a'),
          pickupInventoryFixture('inventory-pickup-b'),
        ]
      );

      expect(hasuraSystemService.getAllUserAddresses).not.toHaveBeenCalled();
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation CreateOrderWithItems'),
        expect.objectContaining({ deliveryAddressId: null })
      );
    });

    it('creates a unified pay-on-delivery order without a deposit from an older client request', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.getAllUserAddresses.mockResolvedValue([
        {
          id: 'address-123',
          address_line_1: '123 Main St',
          city: 'Douala',
          state: 'Littoral',
          postal_code: '00237',
          country: 'CM',
        },
      ] as any);

      const padInventoryFixture = {
        id: 'inventory-pad-123',
        computed_available_quantity: 10,
        selling_price: 5000,
        is_active: true,
        business_location_id: 'location-123',
        item_variant_id: null,
        variant_price_overrides: [],
        item_variant: null,
        business_location: {
          business_id: 'business-123',
          is_active: true,
          operating_hours: null,
          mobile_payment_phone: { is_verified: true },
          address: {
            country: 'CM',
            address_line_1: '123 Main St',
            city: 'Douala',
            state: 'Littoral',
            postal_code: '00237',
          },
          business: {
            id: 'business-123',
            name: 'Test Business',
            can_accept_orders: true,
            is_verified: true,
            user: { 
              id: 'merchant-user-123',
              email: 'merchant@example.com',
              first_name: 'Merchant',
              last_name: 'User',
              country: 'CM',
            },
          },
        },
        item: {
          id: 'item-pad-123',
          name: 'PAD item',
          description: 'Pay at delivery item',
          moderation_status: "approved",
          pay_on_delivery_enabled: true,
          pay_at_pickup_enabled: true,
          shipping_enabled: false,
          currency: 'XAF',
          weight: 1,
          max_order_quantity: null,
          stripe_tax_code_id: null,
          item_variants: [],
          item_sub_category: {
            item_category: { name: 'Test Category' },
          },
        },
      };

      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-pad-123',
        available_balance: 0,
      } as any);

      (service as any).paymentRoutingService = {
        resolveOrderRail: jest.fn().mockResolvedValue({
          rail: 'mobile_money',
          isDiaspora: false,
        }),
        getUserCountryCode: jest.fn().mockResolvedValue('CM'),
        getBusinessCountryCode: jest.fn().mockResolvedValue('CM'),
        resolveTrustedPayerCountry: jest.fn().mockResolvedValue('CM'),
      };

      jest.spyOn(service as any, 'updateReservedQuantities').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'isMarketFlagEnabled').mockResolvedValue(true);
      jest.spyOn(service as any, 'assertDeliveryAvailable').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'calculateItemDeliveryFee').mockResolvedValue({
        baseDeliveryFee: 500,
        perKmDeliveryFee: 0,
        deliveryFee: 500,
        method: 'flat_fee',
        currency: 'XAF',
        country: 'CM',
        isFirstOrderClient: false,
        firstOrderDeliveryFeePromo: false,
        firstOrderBaseDeliveryDiscountAmount: 0,
        baseDeliveryFeeBeforeDiscount: 500,
      });

      const depositCalcService = module.get(DepositCalculationService) as jest.Mocked<DepositCalculationService>;
      depositCalcService.isDepositRequired.mockReturnValue(true);
      depositCalcService.calculateItemDeposit.mockReturnValue({
        depositAmount: 550,
        amountDue: 4950,
        totalAmount: 5500,
        minimumApplied: false,
        percent: 10,
        lines: [{ initialDepositPercent: 10, initialDepositAmount: 500 }],
      });
      (service as any).commissionsService.resolveCheckoutCommission.mockResolvedValue({
        commissionRateBps: 1200,
        promoApplied: false,
      });

      (service as any).mobilePaymentsService = {
        initiatePayment: jest.fn().mockResolvedValue({
          success: true,
          transactionId: 'momo-tx-123',
          message: 'Payment initiated',
        }),
        getProviderForCountry: jest.fn().mockReturnValue('mypvit'),
      };

      (service as any).mobilePaymentsDatabaseService = {
        createTransaction: jest.fn().mockResolvedValue({
          id: 'db-tx-123',
          reference: 'REF-DEP-123',
          status: 'pending',
        }),
      };

      (service as any).waitAndExecuteScheduleService = {
        schedulePaymentTimeout: jest.fn().mockResolvedValue(undefined),
      };

      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({
          business_inventory: [padInventoryFixture],
        })
        .mockResolvedValueOnce({
          supported_payment_systems: [],
        })
        .mockResolvedValueOnce({ item_deals: [] });

      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({
          insert_orders_one: {
            id: 'order-pad-123',
            order_number: 'ORD-PAD-123',
            payment_source: 'mobile_payment',
            currency: 'XAF',
            total_amount: 5500,
            current_status: 'pending',
          },
        })
        .mockResolvedValueOnce({ affected_rows: 1 })
        .mockResolvedValueOnce({
          update_orders_by_pk: { id: 'order-pad-123' },
        });

      const result = await service.createOrder({
        fulfillment_method: 'delivery',
        payment_timing: 'pay_at_delivery',
        phone_number: '+237670000000',
        items: [{ business_inventory_id: 'inventory-pad-123', quantity: 1 }],
        delivery_address_id: 'address-123',
      });

      // New unified pay-on-delivery orders never collect a reservation deposit.
      expect(result).toMatchObject({
        current_status: 'pending',
        payment_transaction: expect.objectContaining({
          mode: 'pay_at_delivery',
        }),
      });
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation CreateOrderWithItems'),
        expect.objectContaining({
          paymentMethod: 'cash_at_delivery',
          paymentTiming: 'pay_at_delivery',
          paymentSource: 'cash',
        })
      );
      expect(
        (service as any).mobilePaymentsDatabaseService.createTransaction
      ).not.toHaveBeenCalled();
    });

    it('rejects pay_at_delivery for Stripe-rail sellers even when the item flag is on', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.getAllUserAddresses.mockResolvedValue([
        {
          id: 'address-ca-1',
          address_line_1: '100 King St',
          city: 'Toronto',
          state: 'ON',
          postal_code: 'M5H 1A1',
          country: 'CA',
        },
      ] as any);
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-ca-1',
        available_balance: 0,
      } as any);

      const stripePadInventory = {
        id: 'inventory-stripe-pad',
        computed_available_quantity: 10,
        selling_price: 20,
        is_active: true,
        business_location_id: 'location-ca',
        item_variant_id: null,
        variant_price_overrides: [],
        item_variant: null,
        business_location: {
          business_id: 'business-ca',
          is_active: true,
          operating_hours: null,
          mobile_payment_phone: { is_verified: true },
          address: {
            country: 'CA',
            address_line_1: '100 King St',
            city: 'Toronto',
            state: 'ON',
            postal_code: 'M5H 1A1',
          },
          business: {
            id: 'business-ca',
            name: 'CA Store',
            can_accept_orders: true,
            is_verified: true,
            user: {
              id: 'merchant-ca',
              email: 'ca@example.com',
              first_name: 'CA',
              last_name: 'Merchant',
              country: 'CA',
            },
          },
        },
        item: {
          id: 'item-stripe-pad',
          name: 'Stale PAD flag',
          description: 'Item still marked pay at delivery',
          moderation_status: 'approved',
          pay_on_delivery_enabled: true,
          pay_at_pickup_enabled: true,
          shipping_enabled: false,
          currency: 'CAD',
          weight: 1,
          max_order_quantity: null,
          stripe_tax_code_id: null,
          item_variants: [],
          item_sub_category: {
            item_category: { name: 'Test Category' },
          },
        },
      };

      (service as any).paymentRoutingService = {
        resolveOrderRail: jest.fn().mockResolvedValue({
          rail: 'stripe',
          isDiaspora: false,
        }),
        getUserCountryCode: jest.fn().mockResolvedValue('CA'),
        getBusinessCountryCode: jest.fn().mockResolvedValue('CA'),
        resolveTrustedPayerCountry: jest.fn().mockResolvedValue('CA'),
      };
      jest.spyOn(service as any, 'updateReservedQuantities').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'isMarketFlagEnabled').mockResolvedValue(true);
      jest.spyOn(service as any, 'assertDeliveryAvailable').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'calculateItemDeliveryFee').mockResolvedValue({
        baseDeliveryFee: 2,
        perKmDeliveryFee: 0,
        deliveryFee: 2,
        method: 'flat_fee',
        currency: 'CAD',
        country: 'CA',
        isFirstOrderClient: false,
        firstOrderDeliveryFeePromo: false,
        firstOrderBaseDeliveryDiscountAmount: 0,
        baseDeliveryFeeBeforeDiscount: 2,
      });

      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({ business_inventory: [stripePadInventory] })
        .mockResolvedValueOnce({ supported_payment_systems: [] })
        .mockResolvedValueOnce({ item_deals: [] });

      await expect(
        service.createOrder({
          fulfillment_method: 'delivery',
          payment_timing: 'pay_at_delivery',
          phone_number: '+14165550123',
          items: [{ business_inventory_id: 'inventory-stripe-pad', quantity: 1 }],
          delivery_address_id: 'address-ca-1',
        })
      ).rejects.toMatchObject({
        status: HttpStatus.BAD_REQUEST,
        response: expect.objectContaining({
          error: 'PAY_AT_DELIVERY_STRIPE_NOT_SUPPORTED',
        }),
      });
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalledWith(
        expect.stringContaining('mutation CreateOrderWithItems'),
        expect.anything()
      );
    });

    it('does not wallet-hold cooked-food MoMo pay-after orders at create', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      configService.get.mockImplementation((key: string) => {
        if (key === 'merchantLifecycle') {
          return { checkoutGateEnabled: false };
        }
        if (key === 'notification') {
          return { orderStatusChangeEnabled: false };
        }
        return undefined;
      });
      // Wallet has balance — regresses if create falls through to finalize.
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-cooked-123',
        available_balance: 50000,
      } as any);
      (service as any).paymentRoutingService = {
        resolveOrderRail: jest.fn().mockResolvedValue({
          rail: 'mobile_money',
          isDiaspora: false,
        }),
        getUserCountryCode: jest.fn().mockResolvedValue('CM'),
        getBusinessCountryCode: jest.fn().mockResolvedValue('CM'),
        resolveTrustedPayerCountry: jest.fn().mockResolvedValue('CM'),
      };
      jest
        .spyOn(service as any, 'updateReservedQuantities')
        .mockResolvedValue(undefined);
      const finalizeSpy = jest
        .spyOn(service as any, 'finalizeClientOrderPayment')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          id: 'order-cooked-123',
          order_number: '29809112',
          payment_status: 'pending',
        });
      jest
        .spyOn(service as any, 'sendOrderPlacedNotifications')
        .mockResolvedValue(undefined);
      (service as any).mobilePaymentsService = {
        initiatePayment: jest.fn(),
        getProviderForCountry: jest.fn().mockReturnValue('mypvit'),
      };

      const cookedPickupInventory = {
        id: 'inventory-cooked-123',
        computed_available_quantity: 10,
        selling_price: 300,
        is_active: true,
        business_location_id: 'location-123',
        item_variant_id: null,
        variant_price_overrides: [],
        item_variant: null,
        business_location: {
          business_id: 'business-123',
          is_active: true,
          operating_hours: null,
          mobile_payment_phone: { is_verified: true },
          address: {
            country: 'CM',
            address_line_1: 'Kitchen St',
            city: 'Douala',
            state: 'Littoral',
            postal_code: '00237',
          },
          business: {
            id: 'business-123',
            name: 'Test Kitchen',
            can_accept_orders: true,
            is_verified: true,
            user: {
              id: 'merchant-user-123',
              email: 'merchant@example.com',
              first_name: 'Merchant',
              last_name: 'User',
              country: 'CM',
            },
          },
        },
        item: {
          id: 'item-cooked-123',
          name: 'Fried Rice',
          description: 'Cooked dish',
          is_cooked_food: true,
          moderation_status: "approved",
          pay_on_delivery_enabled: true,
          pay_at_pickup_enabled: true,
          shipping_enabled: false,
          currency: 'XAF',
          weight: 1,
          max_order_quantity: null,
          stripe_tax_code_id: null,
          item_variants: [],
          item_sub_category: {
            item_category: { name: 'Food' },
          },
        },
      };

      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({
          business_inventory: [cookedPickupInventory],
        })
        .mockResolvedValueOnce({ supported_payment_systems: [] })
        .mockResolvedValueOnce({ item_deals: [] });
      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({
          insert_orders_one: {
            id: 'order-cooked-123',
            order_number: '29809112',
            payment_source: 'mobile_payment',
            payment_status: 'pending',
            current_status: 'pending',
            pay_after_merchant_confirm: true,
          },
        })
        .mockResolvedValueOnce({ affected_rows: 1 });

      const result = await service.createOrder({
        fulfillment_method: 'pickup',
        payment_timing: 'pay_at_pickup',
        phone_number: '+23765410000',
        eat_in: false,
        items: [{ business_inventory_id: 'inventory-cooked-123', quantity: 1 }],
      });

      expect(finalizeSpy).not.toHaveBeenCalled();
      expect(
        (service as any).mobilePaymentsService.initiatePayment
      ).not.toHaveBeenCalled();
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation CreateOrderWithItems'),
        expect.objectContaining({
          payAfterMerchantConfirm: true,
          paymentStatus: 'pending',
          currentStatus: 'pending',
          eatIn: false,
        })
      );
      expect(result).toMatchObject({
        payment_rail: 'mobile_money',
        payment_transaction: expect.objectContaining({
          transaction_id: null,
          mode: 'mobile_money',
          message: expect.stringMatching(/merchant confirmation/i),
        }),
      });
    });

    // ---- per-location pay_at_confirm (#412-#414) ----
    it('flagged location + kill switch ON: ASAP pickup is created pay-after (no hold, no MoMo request)', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      configService.get.mockImplementation((key: string) => {
        if (key === 'merchantLifecycle') {
          return { checkoutGateEnabled: false };
        }
        if (key === 'notification') {
          return { orderStatusChangeEnabled: false };
        }
        return undefined;
      });
      // Wallet has balance — regresses if create falls through to finalize.
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-cooked-123',
        available_balance: 0,
      } as any);
      (service as any).paymentRoutingService = {
        resolveOrderRail: jest.fn().mockResolvedValue({
          rail: 'mobile_money',
          isDiaspora: false,
        }),
        getUserCountryCode: jest.fn().mockResolvedValue('CM'),
        getBusinessCountryCode: jest.fn().mockResolvedValue('CM'),
        resolveTrustedPayerCountry: jest.fn().mockResolvedValue('CM'),
      };
      jest
        .spyOn(service as any, 'updateReservedQuantities')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'isMarketFlagEnabled')
        .mockImplementation(async (key: string) =>
          key === 'pay_after_confirm_location_flag_enabled' ? true : false
        );
      const finalizeSpy = jest
        .spyOn(service as any, 'finalizeClientOrderPayment')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          id: 'order-cooked-123',
          order_number: '29809112',
          payment_status: 'pending',
        });
      jest
        .spyOn(service as any, 'sendOrderPlacedNotifications')
        .mockResolvedValue(undefined);
      (service as any).mobilePaymentsService = {
        initiatePayment: jest.fn(),
        getProviderForCountry: jest.fn().mockReturnValue('mypvit'),
      };

      const cookedPickupInventory = {
        id: 'inventory-cooked-123',
        computed_available_quantity: 10,
        selling_price: 300,
        is_active: true,
        business_location_id: 'location-123',
        item_variant_id: null,
        variant_price_overrides: [],
        item_variant: null,
        business_location: {
          business_id: 'business-123',
          is_active: true,
          operating_hours: null,
          pay_at_confirm: true,
          mobile_payment_phone: { is_verified: true },
          address: {
            country: 'CM',
            address_line_1: 'Kitchen St',
            city: 'Douala',
            state: 'Littoral',
            postal_code: '00237',
          },
          business: {
            id: 'business-123',
            name: 'Test Kitchen',
            can_accept_orders: true,
            is_verified: true,
            user: {
              id: 'merchant-user-123',
              email: 'merchant@example.com',
              first_name: 'Merchant',
              last_name: 'User',
              country: 'CM',
            },
          },
        },
        item: {
          id: 'item-cooked-123',
          name: 'Fried Rice',
          description: 'Cooked dish',
          is_cooked_food: false,
          moderation_status: "approved",
          pay_on_delivery_enabled: true,
          pay_at_pickup_enabled: true,
          shipping_enabled: false,
          currency: 'XAF',
          weight: 1,
          max_order_quantity: null,
          stripe_tax_code_id: null,
          item_variants: [],
          item_sub_category: {
            item_category: { name: 'Hardware' },
          },
        },
      };

      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({
          business_inventory: [cookedPickupInventory],
        })
        .mockResolvedValueOnce({ supported_payment_systems: [] })
        .mockResolvedValueOnce({ item_deals: [] });
      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({
          insert_orders_one: {
            id: 'order-cooked-123',
            order_number: '29809112',
            payment_source: 'mobile_payment',
            payment_status: 'pending',
            current_status: 'pending',
            pay_after_merchant_confirm: true,
          },
        })
        .mockResolvedValueOnce({ affected_rows: 1 });

      const result = await service.createOrder({
        fulfillment_method: 'pickup',
        payment_timing: 'pay_at_pickup',
        phone_number: '+23765410000',
        items: [{ business_inventory_id: 'inventory-cooked-123', quantity: 1 }],
      });

      expect(finalizeSpy).not.toHaveBeenCalled();
      expect(
        (service as any).mobilePaymentsService.initiatePayment
      ).not.toHaveBeenCalled();
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation CreateOrderWithItems'),
        expect.objectContaining({
          payAfterMerchantConfirm: true,
          paymentStatus: 'pending',
          currentStatus: 'pending',
        })
      );
      expect(result).toMatchObject({
        pay_after_merchant_confirm: true,
        payment_transaction: expect.objectContaining({
          transaction_id: null,
          message: expect.stringMatching(/merchant confirmation/i),
        }),
      });
    });

    it('flagged location but kill switch OFF: location is ignored (not pay-after)', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      configService.get.mockImplementation((key: string) => {
        if (key === 'merchantLifecycle') {
          return { checkoutGateEnabled: false };
        }
        if (key === 'notification') {
          return { orderStatusChangeEnabled: false };
        }
        return undefined;
      });
      // Wallet has balance — regresses if create falls through to finalize.
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-cooked-123',
        available_balance: 0,
      } as any);
      (service as any).paymentRoutingService = {
        resolveOrderRail: jest.fn().mockResolvedValue({
          rail: 'mobile_money',
          isDiaspora: false,
        }),
        getUserCountryCode: jest.fn().mockResolvedValue('CM'),
        getBusinessCountryCode: jest.fn().mockResolvedValue('CM'),
        resolveTrustedPayerCountry: jest.fn().mockResolvedValue('CM'),
      };
      jest
        .spyOn(service as any, 'updateReservedQuantities')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'isMarketFlagEnabled')
        .mockImplementation(async (key: string) =>
          key === 'pay_after_confirm_location_flag_enabled' ? false : false
        );
      const finalizeSpy = jest
        .spyOn(service as any, 'finalizeClientOrderPayment')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          id: 'order-cooked-123',
          order_number: '29809112',
          payment_status: 'pending',
        });
      jest
        .spyOn(service as any, 'sendOrderPlacedNotifications')
        .mockResolvedValue(undefined);
      (service as any).mobilePaymentsService = {
        initiatePayment: jest.fn(),
        getProviderForCountry: jest.fn().mockReturnValue('mypvit'),
      };

      const cookedPickupInventory = {
        id: 'inventory-cooked-123',
        computed_available_quantity: 10,
        selling_price: 300,
        is_active: true,
        business_location_id: 'location-123',
        item_variant_id: null,
        variant_price_overrides: [],
        item_variant: null,
        business_location: {
          business_id: 'business-123',
          is_active: true,
          operating_hours: null,
          pay_at_confirm: true,
          mobile_payment_phone: { is_verified: true },
          address: {
            country: 'CM',
            address_line_1: 'Kitchen St',
            city: 'Douala',
            state: 'Littoral',
            postal_code: '00237',
          },
          business: {
            id: 'business-123',
            name: 'Test Kitchen',
            can_accept_orders: true,
            is_verified: true,
            user: {
              id: 'merchant-user-123',
              email: 'merchant@example.com',
              first_name: 'Merchant',
              last_name: 'User',
              country: 'CM',
            },
          },
        },
        item: {
          id: 'item-cooked-123',
          name: 'Fried Rice',
          description: 'Cooked dish',
          is_cooked_food: false,
          moderation_status: "approved",
          pay_on_delivery_enabled: true,
          pay_at_pickup_enabled: true,
          shipping_enabled: false,
          currency: 'XAF',
          weight: 1,
          max_order_quantity: null,
          stripe_tax_code_id: null,
          item_variants: [],
          item_sub_category: {
            item_category: { name: 'Hardware' },
          },
        },
      };

      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({
          business_inventory: [cookedPickupInventory],
        })
        .mockResolvedValueOnce({ supported_payment_systems: [] })
        .mockResolvedValueOnce({ item_deals: [] });
      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({
          insert_orders_one: {
            id: 'order-cooked-123',
            order_number: '29809112',
            payment_source: 'mobile_payment',
            payment_status: 'pending',
            current_status: 'pending',
            pay_after_merchant_confirm: true,
          },
        })
        .mockResolvedValueOnce({ affected_rows: 1 });

      const result = await service.createOrder({
        fulfillment_method: 'pickup',
        payment_timing: 'pay_at_pickup',
        phone_number: '+23765410000',
        items: [{ business_inventory_id: 'inventory-cooked-123', quantity: 1 }],
      });

      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation CreateOrderWithItems'),
        expect.objectContaining({ payAfterMerchantConfirm: false })
      );
    });

    it('unflagged location with kill switch ON: not pay-after', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      configService.get.mockImplementation((key: string) => {
        if (key === 'merchantLifecycle') {
          return { checkoutGateEnabled: false };
        }
        if (key === 'notification') {
          return { orderStatusChangeEnabled: false };
        }
        return undefined;
      });
      // Wallet has balance — regresses if create falls through to finalize.
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-cooked-123',
        available_balance: 0,
      } as any);
      (service as any).paymentRoutingService = {
        resolveOrderRail: jest.fn().mockResolvedValue({
          rail: 'mobile_money',
          isDiaspora: false,
        }),
        getUserCountryCode: jest.fn().mockResolvedValue('CM'),
        getBusinessCountryCode: jest.fn().mockResolvedValue('CM'),
        resolveTrustedPayerCountry: jest.fn().mockResolvedValue('CM'),
      };
      jest
        .spyOn(service as any, 'updateReservedQuantities')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'isMarketFlagEnabled')
        .mockImplementation(async (key: string) =>
          key === 'pay_after_confirm_location_flag_enabled' ? true : false
        );
      const finalizeSpy = jest
        .spyOn(service as any, 'finalizeClientOrderPayment')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          id: 'order-cooked-123',
          order_number: '29809112',
          payment_status: 'pending',
        });
      jest
        .spyOn(service as any, 'sendOrderPlacedNotifications')
        .mockResolvedValue(undefined);
      (service as any).mobilePaymentsService = {
        initiatePayment: jest.fn(),
        getProviderForCountry: jest.fn().mockReturnValue('mypvit'),
      };

      const cookedPickupInventory = {
        id: 'inventory-cooked-123',
        computed_available_quantity: 10,
        selling_price: 300,
        is_active: true,
        business_location_id: 'location-123',
        item_variant_id: null,
        variant_price_overrides: [],
        item_variant: null,
        business_location: {
          business_id: 'business-123',
          is_active: true,
          operating_hours: null,
          pay_at_confirm: false,
          mobile_payment_phone: { is_verified: true },
          address: {
            country: 'CM',
            address_line_1: 'Kitchen St',
            city: 'Douala',
            state: 'Littoral',
            postal_code: '00237',
          },
          business: {
            id: 'business-123',
            name: 'Test Kitchen',
            can_accept_orders: true,
            is_verified: true,
            user: {
              id: 'merchant-user-123',
              email: 'merchant@example.com',
              first_name: 'Merchant',
              last_name: 'User',
              country: 'CM',
            },
          },
        },
        item: {
          id: 'item-cooked-123',
          name: 'Fried Rice',
          description: 'Cooked dish',
          is_cooked_food: false,
          moderation_status: "approved",
          pay_on_delivery_enabled: true,
          pay_at_pickup_enabled: true,
          shipping_enabled: false,
          currency: 'XAF',
          weight: 1,
          max_order_quantity: null,
          stripe_tax_code_id: null,
          item_variants: [],
          item_sub_category: {
            item_category: { name: 'Hardware' },
          },
        },
      };

      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({
          business_inventory: [cookedPickupInventory],
        })
        .mockResolvedValueOnce({ supported_payment_systems: [] })
        .mockResolvedValueOnce({ item_deals: [] });
      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({
          insert_orders_one: {
            id: 'order-cooked-123',
            order_number: '29809112',
            payment_source: 'mobile_payment',
            payment_status: 'pending',
            current_status: 'pending',
            pay_after_merchant_confirm: true,
          },
        })
        .mockResolvedValueOnce({ affected_rows: 1 });

      const result = await service.createOrder({
        fulfillment_method: 'pickup',
        payment_timing: 'pay_at_pickup',
        phone_number: '+23765410000',
        items: [{ business_inventory_id: 'inventory-cooked-123', quantity: 1 }],
      });

      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation CreateOrderWithItems'),
        expect.objectContaining({ payAfterMerchantConfirm: false })
      );
    });

    it('flagged location + wallet covers total: pays immediately from the wallet (not pay-after)', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      configService.get.mockImplementation((key: string) => {
        if (key === 'merchantLifecycle') {
          return { checkoutGateEnabled: false };
        }
        if (key === 'notification') {
          return { orderStatusChangeEnabled: false };
        }
        return undefined;
      });
      // Wallet has balance — regresses if create falls through to finalize.
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-cooked-123',
        available_balance: 50000,
      } as any);
      (service as any).paymentRoutingService = {
        resolveOrderRail: jest.fn().mockResolvedValue({
          rail: 'mobile_money',
          isDiaspora: false,
        }),
        getUserCountryCode: jest.fn().mockResolvedValue('CM'),
        getBusinessCountryCode: jest.fn().mockResolvedValue('CM'),
        resolveTrustedPayerCountry: jest.fn().mockResolvedValue('CM'),
      };
      jest
        .spyOn(service as any, 'updateReservedQuantities')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'isMarketFlagEnabled')
        .mockImplementation(async (key: string) =>
          key === 'pay_after_confirm_location_flag_enabled' ? true : false
        );
      const finalizeSpy = jest
        .spyOn(service as any, 'finalizeClientOrderPayment')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          id: 'order-cooked-123',
          order_number: '29809112',
          payment_status: 'pending',
        });
      jest
        .spyOn(service as any, 'sendOrderPlacedNotifications')
        .mockResolvedValue(undefined);
      (service as any).mobilePaymentsService = {
        initiatePayment: jest.fn(),
        getProviderForCountry: jest.fn().mockReturnValue('mypvit'),
      };

      const cookedPickupInventory = {
        id: 'inventory-cooked-123',
        computed_available_quantity: 10,
        selling_price: 300,
        is_active: true,
        business_location_id: 'location-123',
        item_variant_id: null,
        variant_price_overrides: [],
        item_variant: null,
        business_location: {
          business_id: 'business-123',
          is_active: true,
          operating_hours: null,
          pay_at_confirm: true,
          mobile_payment_phone: { is_verified: true },
          address: {
            country: 'CM',
            address_line_1: 'Kitchen St',
            city: 'Douala',
            state: 'Littoral',
            postal_code: '00237',
          },
          business: {
            id: 'business-123',
            name: 'Test Kitchen',
            can_accept_orders: true,
            is_verified: true,
            user: {
              id: 'merchant-user-123',
              email: 'merchant@example.com',
              first_name: 'Merchant',
              last_name: 'User',
              country: 'CM',
            },
          },
        },
        item: {
          id: 'item-cooked-123',
          name: 'Fried Rice',
          description: 'Cooked dish',
          is_cooked_food: false,
          moderation_status: "approved",
          pay_on_delivery_enabled: true,
          pay_at_pickup_enabled: true,
          shipping_enabled: false,
          currency: 'XAF',
          weight: 1,
          max_order_quantity: null,
          stripe_tax_code_id: null,
          item_variants: [],
          item_sub_category: {
            item_category: { name: 'Hardware' },
          },
        },
      };

      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({
          business_inventory: [cookedPickupInventory],
        })
        .mockResolvedValueOnce({ supported_payment_systems: [] })
        .mockResolvedValueOnce({ item_deals: [] });
      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({
          insert_orders_one: {
            id: 'order-cooked-123',
            order_number: '29809112',
            payment_source: 'mobile_payment',
            payment_status: 'pending',
            current_status: 'pending',
            pay_after_merchant_confirm: true,
          },
        })
        .mockResolvedValueOnce({ affected_rows: 1 });

      const result = await service.createOrder({
        fulfillment_method: 'pickup',
        payment_timing: 'pay_at_pickup',
        phone_number: '+23765410000',
        items: [{ business_inventory_id: 'inventory-cooked-123', quantity: 1 }],
      });

      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation CreateOrderWithItems'),
        expect.objectContaining({ payAfterMerchantConfirm: false })
      );
      expect(finalizeSpy).toHaveBeenCalled();
    });

    // ---- Multi-location any-flagged twin ----
    it('multi-location cart with any flagged location: whole cart becomes pay-after', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-123',
        available_balance: 0,
      } as any);
      (service as any).paymentRoutingService = {
        resolveOrderRail: jest.fn().mockResolvedValue({
          rail: 'mobile_money',
          isDiaspora: false,
        }),
        getUserCountryCode: jest.fn().mockResolvedValue('CM'),
        getBusinessCountryCode: jest.fn().mockResolvedValue('CM'),
        resolveTrustedPayerCountry: jest.fn().mockResolvedValue('CM'),
      };
      jest.spyOn(service as any, 'updateReservedQuantities').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'isMarketFlagEnabled')
        .mockImplementation(async (key: string) =>
          key === 'pay_after_confirm_location_flag_enabled' ? true : false
        );
      jest.spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({ id: 'order-123', order_number: '12345678' });
      jest.spyOn(service as any, 'sendOrderPlacedNotifications').mockResolvedValue(undefined);
      configService.get.mockImplementation((key: string) => {
        if (key === 'merchantLifecycle') {
          return { checkoutGateEnabled: false };
        }
        if (key === 'notification') {
          return { orderStatusChangeEnabled: false };
        }
        return undefined;
      });
      (service as any).mobilePaymentsService = {
        initiatePayment: jest.fn(),
        getProviderForCountry: jest.fn().mockReturnValue('mypvit'),
      };
      const finalizeSpy = jest.spyOn(service as any, 'finalizeClientOrderPayment')
        .mockResolvedValue(undefined);

      const flaggedInv = {
        id: 'inv-flagged',
        computed_available_quantity: 10,
        selling_price: 1000,
        is_active: true,
        business_location_id: 'loc-flagged',
        item_variant_id: null,
        variant_price_overrides: [],
        business_location: {
          business_id: 'biz-1',
          is_active: true,
          pay_at_confirm: true,
          mobile_payment_phone: { is_verified: true },
          address: { country: 'CM' },
          business: {
            id: 'biz-1',
            name: 'Flagged Store',
            can_accept_orders: true,
            is_verified: true,
            user: { id: 'm-1', country: 'CM' },
          },
        },
        item: {
          id: 'item-f',
          name: 'Flagged Item',
          is_cooked_food: false,
          moderation_status: "approved",
          pay_on_delivery_enabled: true,
          pay_at_pickup_enabled: true,
          currency: 'XAF',
          item_variants: [],
          item_sub_category: { item_category: { name: 'Hardware' } },
        },
      };
      const unflaggedInv = {
        ...flaggedInv,
        id: 'inv-unflagged',
        business_location_id: 'loc-unflagged',
        business_location: {
          ...flaggedInv.business_location,
          id: 'loc-unflagged',
          pay_at_confirm: false,
        },
        item: { ...flaggedInv.item, id: 'item-u', name: 'Unflagged Item', pay_at_pickup_enabled: true },
      };

      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({ business_inventory: [flaggedInv, unflaggedInv] })
        .mockResolvedValueOnce({ supported_payment_systems: [] })
        .mockResolvedValueOnce({ item_deals: [] });
      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({
          insert_orders_one: {
            id: 'order-123',
            order_number: '12345678',
            pay_after_merchant_confirm: true,
          },
        })
        .mockResolvedValueOnce({ affected_rows: 1 });

      await service.createOrder({
        fulfillment_method: 'pickup',
        payment_timing: 'pay_at_pickup',
        phone_number: '+237654100000',
        items: [
          { business_inventory_id: 'inv-flagged', quantity: 1 },
          { business_inventory_id: 'inv-unflagged', quantity: 1 },
        ],
      });

      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation CreateOrderWithItems'),
        expect.objectContaining({ payAfterMerchantConfirm: true })
      );
      expect(finalizeSpy).not.toHaveBeenCalled();
    });

    it('calculates the MoMo deposit from the post-credit total', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.getAllUserAddresses.mockResolvedValue([
        {
          id: 'address-123',
          address_line_1: '123 Main St',
          city: 'Douala',
          state: 'Littoral',
          postal_code: '00237',
          country: 'CM',
        },
      ] as any);
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-pad-123',
        available_balance: 0,
      } as any);
      (service as any).paymentRoutingService = {
        resolveOrderRail: jest.fn().mockResolvedValue({
          rail: 'mobile_money',
          isDiaspora: false,
        }),
        getUserCountryCode: jest.fn().mockResolvedValue('CM'),
        getBusinessCountryCode: jest.fn().mockResolvedValue('CM'),
        resolveTrustedPayerCountry: jest.fn().mockResolvedValue('CM'),
      };
      (service as any).purchaseCreditsService = {
        plan: jest.fn().mockResolvedValue({
          total: 1000,
          allocations: [{ grantId: 'g1', amount: 1000 }],
        }),
        commit: jest.fn().mockResolvedValue(undefined),
      };
      jest.spyOn(service as any, 'updateReservedQuantities').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'isMarketFlagEnabled').mockResolvedValue(true);
      jest.spyOn(service as any, 'assertDeliveryAvailable').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'calculateItemDeliveryFee').mockResolvedValue({
        baseDeliveryFee: 500,
        perKmDeliveryFee: 0,
        deliveryFee: 500,
        method: 'flat_fee',
        currency: 'XAF',
        country: 'CM',
        isFirstOrderClient: false,
        firstOrderDeliveryFeePromo: false,
        firstOrderBaseDeliveryDiscountAmount: 0,
        baseDeliveryFeeBeforeDiscount: 500,
      });
      const depositCalcService = module.get(
        DepositCalculationService
      ) as jest.Mocked<DepositCalculationService>;
      depositCalcService.isDepositRequired.mockReturnValue(true);
      depositCalcService.calculateItemDeposit.mockReturnValue({
        depositAmount: 450,
        amountDue: 4050,
        totalAmount: 4500,
        minimumApplied: false,
        percent: 10,
        lines: [{ initialDepositPercent: 10, initialDepositAmount: 500 }],
      });
      (service as any).mobilePaymentsService = {
        initiatePayment: jest.fn().mockResolvedValue({
          success: true,
          transactionId: 'momo-tx-credit',
          message: 'Payment initiated',
        }),
        getProviderForCountry: jest.fn().mockReturnValue('mypvit'),
      };
      (service as any).mobilePaymentsDatabaseService = {
        createTransaction: jest.fn().mockResolvedValue({
          id: 'db-tx-credit',
          reference: 'REF-DEP-CREDIT',
          status: 'pending',
        }),
      };
      (service as any).waitAndExecuteScheduleService = {
        schedulePaymentTimeout: jest.fn().mockResolvedValue(undefined),
      };
      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({
          business_inventory: [
            {
              id: 'inventory-pad-123',
              computed_available_quantity: 10,
              selling_price: 5000,
              is_active: true,
              business_location_id: 'location-123',
              item_variant_id: null,
              variant_price_overrides: [],
              item_variant: null,
              business_location: {
                business_id: 'business-123',
                is_active: true,
                operating_hours: null,
                mobile_payment_phone: { is_verified: true },
                address: {
                  country: 'CM',
                  address_line_1: '123 Main St',
                  city: 'Douala',
                  state: 'Littoral',
                  postal_code: '00237',
                },
                business: {
                  id: 'business-123',
                  name: 'Test Business',
                  can_accept_orders: true,
                  is_verified: true,
                  user: {
                    id: 'merchant-user-123',
                    email: 'merchant@example.com',
                    first_name: 'Merchant',
                    last_name: 'User',
                    country: 'CM',
                  },
                },
              },
              item: {
                name: 'Pay at delivery item',
                description: 'Pay at delivery item',
                moderation_status: "approved",
                pay_on_delivery_enabled: true,
                pay_at_pickup_enabled: true,
                shipping_enabled: false,
                currency: 'XAF',
                weight: 1,
                max_order_quantity: null,
                stripe_tax_code_id: null,
                item_variants: [],
                item_sub_category: { item_category: { name: 'Test Category' } },
              },
            },
          ],
        })
        .mockResolvedValueOnce({ supported_payment_systems: [] })
        .mockResolvedValueOnce({ item_deals: [] });
      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({
          insert_orders_one: {
            id: 'order-pad-credit',
            order_number: 'ORD-PAD-CREDIT',
            payment_source: 'mobile_payment',
            currency: 'XAF',
            total_amount: 4500,
            current_status: 'pending',
          },
        })
        .mockResolvedValueOnce({ affected_rows: 1 })
        .mockResolvedValueOnce({
          update_orders_by_pk: { id: 'order-pad-credit' },
        });

      await service.createOrder({
        fulfillment_method: 'delivery',
        payment_timing: 'pay_at_delivery',
        phone_number: '+237670000000',
        items: [{ business_inventory_id: 'inventory-pad-123', quantity: 1 }],
        delivery_address_id: 'address-123',
      });

      expect(depositCalcService.calculateItemDeposit).toHaveBeenCalledWith(
        expect.objectContaining({
          currency: 'XAF',
          orderTotal: 4500,
          lines: [expect.objectContaining({ unitPrice: 5000, quantity: 1 })],
        })
      );
    });
  });

  describe.skip('confirmOrder', () => {
    it('should confirm an order successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: mockOrder,
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'confirmed',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.confirmOrder({
        orderId: 'order-123',
        notes: 'Confirmed by business',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('confirmed');
      expect(orderStatusService.updateOrderStatus).toHaveBeenCalledWith(
        'order-123',
        'confirmed'
      );
    });

    it('should throw error if user is not a business', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);

      await expect(
        service.confirmOrder({ orderId: 'order-123' })
      ).rejects.toThrow(
        new HttpException(
          'Only business users can confirm orders',
          HttpStatus.FORBIDDEN
        )
      );
    });

    it('should throw error if order not found', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.executeQuery.mockResolvedValue({ orders_by_pk: null });

      await expect(
        service.confirmOrder({ orderId: 'order-123' })
      ).rejects.toThrow(
        new HttpException('Order not found', HttpStatus.NOT_FOUND)
      );
    });

    it('should throw error if order is not in pending status', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...mockOrder, current_status: 'confirmed' },
      });

      await expect(
        service.confirmOrder({ orderId: 'order-123' })
      ).rejects.toThrow(
        new HttpException(
          'Cannot confirm order in confirmed status',
          HttpStatus.BAD_REQUEST
        )
      );
    });
  });

  describe.skip('completePreparation', () => {
    it('should complete preparation successfully from confirmed status', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...mockOrder, current_status: 'confirmed' },
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'ready_for_pickup',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.completePreparation({
        orderId: 'order-123',
        notes: 'Preparation completed',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('ready_for_pickup');
    });

    it('should complete preparation successfully from preparing status', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...mockOrder, current_status: 'preparing' },
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'ready_for_pickup',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.completePreparation({
        orderId: 'order-123',
        notes: 'Preparation completed',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('ready_for_pickup');
    });
  });

  describe.skip('completePreparationBatch', () => {
    it('should complete preparation for multiple orders successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...mockOrder, current_status: 'preparing' },
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'ready_for_pickup',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.completePreparationBatch({
        orderIds: ['order-123', 'order-456'],
        notes: 'Batch complete preparation',
      });

      expect(result.success).toBe(true);
      expect(result.results).toHaveLength(2);
      expect(result.results.every((r) => r.success)).toBe(true);
    });

    it('should return partial success when some orders fail', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.executeQuery
        .mockResolvedValueOnce({
          orders_by_pk: { ...mockOrder, current_status: 'preparing' },
        })
        .mockResolvedValueOnce({
          orders_by_pk: { ...mockOrder, current_status: 'confirmed' },
        });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'ready_for_pickup',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.completePreparationBatch({
        orderIds: ['order-123', 'order-456'],
        notes: 'Batch complete preparation',
      });

      expect(result.success).toBe(true);
      expect(result.results).toHaveLength(2);
      expect(result.results.filter((r) => r.success)).toHaveLength(1);
      expect(result.results.filter((r) => !r.success)).toHaveLength(1);
    });
  });

  describe.skip('getOrder', () => {
    beforeEach(() => {
      agentHoldService.getHoldPercentageForAgent.mockResolvedValue(80); // 80% hold percentage
    });

    it('should assign order to agent successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: mockReadyOrder,
      });
      hasuraSystemService.executeQuery.mockResolvedValue({
        accounts: [mockAgentAccount],
      });
      hasuraSystemService.executeMutation.mockResolvedValue({
        affected_rows: 1,
      });
      hasuraUserService.executeMutation.mockResolvedValue({
        update_orders_by_pk: {
          ...mockReadyOrder,
          current_status: 'assigned_to_agent',
          assigned_agent_id: 'agent-123',
        },
      });

      const result = await service.getOrder({ orderId: 'order-123' });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('assigned_to_agent');
      expect(result.holdAmount).toBe(80.0); // 80% of 100
    });

    it('should throw error if user is not an agent', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);

      await expect(service.getOrder({ orderId: 'order-123' })).rejects.toThrow(
        new HttpException(
          'Only agent users can get orders',
          HttpStatus.FORBIDDEN
        )
      );
    });

    it('should throw error if order is not ready for pickup', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...mockOrder, current_status: 'pending' },
      });

      await expect(service.getOrder({ orderId: 'order-123' })).rejects.toThrow(
        new HttpException(
          'Cannot get order in pending status',
          HttpStatus.BAD_REQUEST
        )
      );
    });

    it('should throw error if agent has insufficient balance', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: mockReadyOrder,
      });
      hasuraSystemService.executeQuery.mockResolvedValue({
        accounts: [{ ...mockAgentAccount, available_balance: 50.0 }],
      });

      await expect(service.getOrder({ orderId: 'order-123' })).rejects.toThrow(
        new HttpException(
          'Insufficient balance. Required: 80 USD, Available: 50 USD',
          HttpStatus.FORBIDDEN
        )
      );
    });

    it('should throw error if agent has no account for currency', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: mockReadyOrder,
      });
      hasuraSystemService.executeQuery.mockResolvedValue({
        accounts: [],
      });

      await expect(service.getOrder({ orderId: 'order-123' })).rejects.toThrow(
        new HttpException(
          'No account found for currency USD',
          HttpStatus.BAD_REQUEST
        )
      );
    });
  });

  describe.skip('pickUpOrder', () => {
    const assignedOrder = {
      ...mockOrder,
      current_status: 'assigned_to_agent',
      assigned_agent_id: 'agent-123',
      payment_timing: 'pay_at_delivery',
      payment_status: 'pending',
      subtotal: 80,
      base_delivery_fee: 5,
      per_km_delivery_fee: 0,
      business: { user_id: 'user-123', id: 'business-123' },
      client: { user_id: 'client-456', id: 'client-123' },
      order_items: [],
    };

    it('should pick up order successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: assignedOrder,
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...assignedOrder,
        current_status: 'picked_up',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.pickUpOrder({
        orderId: 'order-123',
        notes: 'Picked up from business location',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('picked_up');
      expect(stripeCaptureService.captureOrderPaymentIntent).not.toHaveBeenCalled();
    });

    it('captures authorized Stripe payment at pickup', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...assignedOrder,
          payment_timing: 'pay_now',
          payment_source: 'credit_card',
          payment_status: 'authorized',
        },
      });
      hasuraSystemService.executeMutation.mockResolvedValue({
        order_holds: [{ id: 'hold-1', item_settlement_completed_at: '2024-01-02' }],
      });
      stripeCaptureService.captureOrderPaymentIntent.mockResolvedValue({
        success: true,
        captured: true,
      });
      const finalizeSpy = jest
        .spyOn(service as any, 'finalizeStripeCapturedOrderPayment')
        .mockResolvedValue(undefined);
      const processSpy = jest
        .spyOn(service, 'processOrderPayment')
        .mockResolvedValue(undefined);
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...assignedOrder,
        current_status: 'picked_up',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      await service.pickUpOrder({ orderId: 'order-123' });

      expect(stripeCaptureService.captureOrderPaymentIntent).toHaveBeenCalledWith({
        orderId: 'order-123',
        orderNumber: assignedOrder.order_number,
      });
      expect(finalizeSpy).toHaveBeenCalledWith(assignedOrder.order_number);
      expect(processSpy).toHaveBeenCalledWith('order-123');
      finalizeSpy.mockRestore();
      processSpy.mockRestore();
    });

    it('does not capture Stripe when order was already paid from wallet', async () => {
      await (service as any).captureStripeAuthorizedOrderIfNeeded({
        id: 'order-123',
        order_number: assignedOrder.order_number,
        payment_timing: 'pay_now',
        payment_source: 'wallet',
        payment_status: 'paid',
        fulfillment_method: 'pickup',
      });

      expect(stripeCaptureService.captureOrderPaymentIntent).not.toHaveBeenCalled();
    });

    it('does not capture Stripe when payment_status is already paid', async () => {
      await (service as any).captureStripeAuthorizedOrderIfNeeded({
        id: 'order-123',
        order_number: assignedOrder.order_number,
        payment_timing: 'pay_now',
        payment_source: 'credit_card',
        payment_status: 'paid',
        fulfillment_method: 'pickup',
      });

      expect(stripeCaptureService.captureOrderPaymentIntent).not.toHaveBeenCalled();
    });
  });

  describe('createOrder #594 dedicated coverage (scheduled windows only)', () => {
    type EvalCtx = { dedicated?: { slotId?: string; preferredDate?: string } };
    type GateError = { getStatus?: () => number; getResponse?: () => unknown } | null;
    const STOP = new Error('stop-after-insert-variables');
    const WINDOW = { slot_id: 'slot-afternoon', preferred_date: '2026-10-20' };
    const NO_AGENT = {
      available: false,
      estimatedDeliveryMinutes: null,
      reason: 'NO_ELIGIBLE_AGENT',
      ruleId: 'agent-in-region',
      metadata: { radiusKm: 10, eligibleAgentCount: 0 },
    };
    const COVERED = {
      available: true,
      estimatedDeliveryMinutes: null,
      reason: null,
      ruleId: null,
      metadata: {
        radiusKm: 10,
        eligibleAgentCount: 0,
        coverage: 'dedicated',
        coverageSlotKey: 'afternoon',
        coverageDate: '2026-10-20',
        dedicatedAgentCount: 1,
      },
    };
    const NEARBY = {
      available: true,
      estimatedDeliveryMinutes: 30,
      reason: null,
      ruleId: null,
      metadata: { radiusKm: 10, eligibleAgentCount: 2 },
    };

    function inventoryFixture() {
      return {
        id: 'inventory-ded-1',
        computed_available_quantity: 10,
        selling_price: 5000,
        is_active: true,
        business_location_id: 'location-ded-1',
        item_variant_id: null,
        variant_price_overrides: [],
        item_variant: null,
        business_location: {
          id: 'location-ded-1',
          business_id: 'business-ded-1',
          is_active: true,
          operating_hours: null,
          mobile_payment_phone: { is_verified: true },
          address: { country: 'CM', city: 'Douala', state: 'Littoral', latitude: 4.05, longitude: 9.7 },
          business: {
            id: 'business-ded-1',
            name: 'Dedicated Store',
            can_accept_orders: true,
            is_verified: true,
            user: { id: 'merchant-ded', email: 'm@example.com', first_name: 'M', last_name: 'S', country: 'CM' },
          },
        },
        item: {
          id: 'item-ded-1',
          name: 'Rice',
          description: 'Rice',
          moderation_status: 'approved',
          pay_on_delivery_enabled: true,
          pay_at_pickup_enabled: true,
          shipping_enabled: false,
          currency: 'XAF',
          weight: 1,
          max_order_quantity: null,
          stripe_tax_code_id: null,
          item_variants: [],
          item_sub_category: { item_category: { name: 'Groceries' } },
        },
      };
    }

    /**
     * Runs createOrder up to the order insert and returns the insert variables
     * (or the HttpException the gate threw), plus the availability contexts.
     */
    async function place(opts: {
      cashDelivery?: {
        noPhone?: boolean;
        locationPayAtConfirm?: boolean;
        balance?: number;
        method?: 'cash_at_delivery' | 'cash_at_pickup' | 'online';
        timing?: 'pay_at_delivery' | 'pay_at_pickup' | 'pay_now';
        pickup?: boolean;
        cooked?: boolean;
        price?: number;
        diaspora?: boolean;
        mobileMoney?: boolean;
        itemDisabled?: boolean;
        noInternalAgent?: boolean;
      };
      flag: boolean;
      window?: typeof WINDOW | null;
      evaluate: (ctx: EvalCtx) => unknown;
      /** Let the insert succeed and run on past it (PR 6: the slot reminder is scheduled after the window). */
      complete?: boolean;
      /** dedicated_covered_slots preflight would list (default: the window). */
      offered?: Array<{ slot_id: string; date: string }>;
      /** Let the insert succeed and fail the window insert (QA #605 N2). */
      windowFails?: boolean;
      phoneCheck?: {
        rail: 'stripe' | 'mobile_money';
        profilePhone: string | null;
        balance?: number;
        timing?: 'pay_now' | 'pay_at_pickup';
        cash?: boolean;
        strikeCount?: number;
      };
    }) {
      // Private collaborators are swapped the same way as the rest of this file.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const loose = service as any;
      hasuraUserService.getUser.mockResolvedValue(
        opts.phoneCheck
          ? { ...mockClientUser, phone_number: opts.phoneCheck.profilePhone }
          : mockClientUser
      );
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.getAllUserAddresses.mockResolvedValue([
        { id: 'address-ded', address_line_1: '1 Rue', city: 'Douala', state: 'Littoral', postal_code: '00237', country: 'CM', latitude: 4.06, longitude: 9.71 },
      ] as never);
      hasuraSystemService.getAccount.mockResolvedValue({ id: 'acc-ded', available_balance: opts.phoneCheck?.balance ?? 0 } as never);
      loose.paymentRoutingService = {
        resolveOrderRail: jest.fn().mockResolvedValue({ rail: 'mobile_money', isDiaspora: false }),
        getUserCountryCode: jest.fn().mockResolvedValue('CM'),
        getBusinessCountryCode: jest.fn().mockResolvedValue('CM'),
        resolveTrustedPayerCountry: jest.fn().mockResolvedValue('CM'),
      };
      if (opts.phoneCheck) {
        loose.paymentRoutingService.resolveOrderRail.mockResolvedValue({
          rail: opts.phoneCheck.rail,
          isDiaspora: false,
        });
        jest.spyOn(loose, 'resolveCheckoutChargePhone').mockResolvedValue(
          opts.phoneCheck.profilePhone || ''
        );
      }
      if (opts.phoneCheck?.cash) {
        const strikes = Array.from({ length: opts.phoneCheck.strikeCount ?? 0 }, (_, i) => ({
          id: String(i),
          created_at: new Date().toISOString(),
        }));
        loose.cashAtPickupService = new CashPickupServiceForPhoneTest({
          executeQuery: jest.fn().mockResolvedValue({
            client_cash_pickup_strikes: strikes,
            open_orders: { aggregate: { count: 0 } },
            completed_orders: { aggregate: { count: 0 } },
          }),
        } as never);
      }
      const collectionFee = jest.fn().mockResolvedValue({
        feeAmount: 0.6, bearer: 'CUSTOMER', rateBps: 290,
      });
      const stripeCheckout = opts.cashDelivery
        ? jest.spyOn(loose, 'createStripeOrderCheckout').mockResolvedValue({})
        : jest.fn();
      const stripeIntent = opts.cashDelivery
        ? jest.spyOn(loose, 'createStripeOrderPaymentIntent').mockResolvedValue({})
        : jest.fn();
      const walletFinalize = opts.cashDelivery
        ? jest.spyOn(loose, 'finalizeClientOrderPayment').mockResolvedValue(undefined)
        : jest.fn();
      if (opts.cashDelivery) {
        const c = opts.cashDelivery;
        loose.paymentRoutingService.resolveRailForCountry = jest.fn(
          async (country?: string) => (country === 'CA' && !c.diaspora && !c.mobileMoney ? 'stripe' : 'mobile_money')
        );
        const address = {
          country: 'CA', city: "L'Assomption", state: 'Quebec',
          address_line_1: '3810 Rue Magnan', postal_code: 'J5W 0L1',
          latitude: 45.9016744, longitude: -73.4232639,
        };
        loose.__stripeCashInventory = (() => {
          const inv = inventoryFixture();
          inv.selling_price = c.price ?? 10;
          inv.business_location.address = address;
          inv.business_location.business.user.country = 'CA';
          inv.item.currency = 'CAD';
          inv.item.pay_on_delivery_enabled = true;
          Object.assign(inv.item, { is_cooked_food: c.cooked === true });
          return inv;
        })();
        hasuraUserService.getUser.mockResolvedValue({ ...mockClientUser, phone_number: null });
        hasuraSystemService.getAllUserAddresses.mockResolvedValue([{ id: 'address-ded', ...address }] as never);
        loose.paymentRoutingService.resolveOrderRail.mockResolvedValue({
          rail: 'stripe', source: c.diaspora ? 'payer' : 'seller', isDiaspora: c.diaspora === true,
        });
        loose.paymentRoutingService.hasActiveOnlinePaymentRail = jest.fn().mockResolvedValue(true);
        loose.paymentRoutingService.getUserCountryCode.mockResolvedValue('CA');
        loose.paymentRoutingService.getBusinessCountryCode.mockResolvedValue('CA');
        loose.paymentRoutingService.resolveTrustedPayerCountry.mockResolvedValue('CA');
        jest.spyOn(loose, 'resolveCheckoutChargePhone').mockResolvedValue('');
        jest.spyOn(loose, 'calculateItemDeliveryFee').mockResolvedValue({
          baseDeliveryFee: 5, perKmDeliveryFee: 0, deliveryFee: 5, method: 'flat_fee', currency: 'CAD', country: 'CA',
        });
        loose.paymentMethodFeeConfigService = { computeCollectionFee: collectionFee };
        loose.cashAtPickupService = { getBuyerCashStanding: jest.fn().mockResolvedValue({ eligible: true }) };
        loose.serviceFeeService = { ...loose.serviceFeeService, resolve: jest.fn().mockResolvedValue(0.99) };
        loose.agentCashLedgerService = { getMaxOrderAmount: jest.fn().mockResolvedValue(150) };
        jest.spyOn(loose, 'hasAvailableInternalAgentForCashDelivery').mockResolvedValue(true);
        if (c.mobileMoney) {
          const mmAddress = {
            country: 'CM', city: 'Douala', state: 'Littoral',
            address_line_1: '1 Rue', postal_code: '00237',
            latitude: 4.06, longitude: 9.71,
          };
          const inv = loose.__stripeCashInventory;
          inv.business_location.address = mmAddress;
          inv.business_location.business.user.country = 'CM';
          inv.item.currency = 'XAF';
          hasuraSystemService.getAllUserAddresses.mockResolvedValue([{ id: 'address-ded', ...mmAddress }] as never);
          loose.paymentRoutingService.resolveOrderRail.mockResolvedValue(
            c.diaspora
              ? { rail: 'stripe', source: 'payer', isDiaspora: true }
              : { rail: 'mobile_money', source: 'seller', isDiaspora: false }
          );
          loose.paymentRoutingService.getUserCountryCode.mockResolvedValue('CM');
          loose.paymentRoutingService.getBusinessCountryCode.mockResolvedValue('CM');
          loose.paymentRoutingService.resolveTrustedPayerCountry.mockResolvedValue('CM');
          loose.paymentMethodFeeConfigService = { computeCollectionFee: jest.fn().mockResolvedValue(null) };
          loose.agentCashLedgerService = { getMaxOrderAmount: jest.fn().mockResolvedValue(25000) };
          jest.spyOn(loose, 'resolveCheckoutChargePhone').mockResolvedValue(c.noPhone ? '' : '+237670000000');
          if (c.cooked && c.method === 'online') hasuraUserService.getUser.mockResolvedValue({ ...mockClientUser, phone_number: '+237670000000' });
          if (c.locationPayAtConfirm) {
            Object.assign(inv.business_location, { pay_at_confirm: true });
            jest.spyOn(loose, 'isPayAfterLocationFlagEnabled').mockResolvedValue(true);
          }
          if (c.balance != null) {
            hasuraSystemService.getAccount.mockResolvedValue({ id: 'acc-ded', available_balance: c.balance } as never);
          }
          if (c.itemDisabled) inv.item.pay_on_delivery_enabled = false;
          if (c.noInternalAgent) {
            jest.spyOn(loose, 'hasAvailableInternalAgentForCashDelivery').mockResolvedValue(false);
          }
        }
      }
      const isEnabled = jest.fn(async (country?: string | null) => opts.flag && country === 'CM');
      loose.dedicatedAgentsConfig = { isEnabled };
      const coveredSlots = jest.fn(async () => opts.offered ?? [{ slot_id: WINDOW.slot_id, date: WINDOW.preferred_date }]);
      loose.dedicatedCheckoutCoverage = { coveredSlots };
      const compensate = jest.spyOn(loose, 'compensateUnpaidCreate').mockResolvedValue(undefined);
      if (opts.windowFails) {
        jest.spyOn(loose, 'updateReservedQuantities').mockResolvedValue(undefined);
        loose.deliveryWindowsService = { createDeliveryWindow: jest.fn().mockRejectedValue(new Error('window insert failed')) };
      }
      const evaluate = jest.fn(async (ctx: EvalCtx) => opts.evaluate(ctx));
      loose.deliveryAvailabilityService = { evaluate };
      jest.spyOn(loose, 'isMarketFlagEnabled').mockResolvedValue(true);
      jest.spyOn(loose, 'assertMerchantOpenForCheckout').mockResolvedValue(undefined);
      jest.spyOn(loose, 'calculateItemDeliveryFee').mockResolvedValue({
        baseDeliveryFee: 500,
        perKmDeliveryFee: 0,
        deliveryFee: 500,
        method: 'flat_fee',
        currency: 'XAF',
        country: 'CM',
        isFirstOrderClient: false,
        firstOrderDeliveryFeePromo: false,
        firstOrderBaseDeliveryDiscountAmount: 0,
        baseDeliveryFeeBeforeDiscount: 500,
      });
      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({ business_inventory: [opts.cashDelivery ? loose.__stripeCashInventory : inventoryFixture()] })
        .mockResolvedValueOnce({ supported_payment_systems: [] })
        .mockResolvedValueOnce({ item_deals: [] });
      const scheduleForOrder = jest.fn().mockResolvedValue(undefined);
      loose.dedicatedSlotReminder = { scheduleForOrder };
      if (opts.complete) {
        loose.deliveryWindowsService = { createDeliveryWindow: jest.fn().mockResolvedValue({ id: 'window-ded-1' }) };
        jest.spyOn(loose, 'updateReservedQuantities').mockResolvedValue(undefined);
      }
      let insertVars: Record<string, unknown> | null = null;
      hasuraSystemService.executeMutation.mockImplementation(async (q: string, vars?: Record<string, unknown>) => {
        if (q.includes('mutation CreateOrderWithItems')) {
          insertVars = vars ?? null;
          if (opts.windowFails) {
            return { insert_orders_one: { id: 'order-ded-1', order_number: 'ORD-DED-1', current_status: 'pending', payment_status: 'pending' } };
          }
          if (!opts.complete) throw STOP;
          return {
            insert_orders_one: {
              id: 'order-ded-1',
              order_number: 'ORD-DED-1',
              current_status: 'pending',
              currency: 'XAF',
              total_amount: 10500,
              payment_source: 'mobile_payment',
            },
          };
        }
        if (opts.windowFails && q.includes('mutation MarkOrderTimingScheduled')) throw STOP;
        return {};
      });
      let error: unknown = null;
      let created: unknown = null;
      const originalPayments = loose.mobilePaymentsService;
      const mobileInit = jest.fn().mockResolvedValue({ success: false, message: 'unexpected' });
      if (opts.cashDelivery?.mobileMoney) {
        loose.mobilePaymentsService = {
          ...loose.mobilePaymentsService,
          getProviderForCountry: (...args: unknown[]) => originalPayments?.getProviderForCountry?.(...args),
          initiatePayment: mobileInit,
        };
      }
      try {
        if (opts.cashDelivery) {
          const c = opts.cashDelivery;
          created = await service.createOrder({
            fulfillment_method: c.pickup ? 'pickup' : 'delivery',
            payment_timing: c.timing ?? 'pay_at_delivery',
            ...(c.method ? { payment_method: c.method } : {}),
            items: [{ business_inventory_id: 'inventory-ded-1', quantity: 1 }],
            ...(c.pickup ? {} : { delivery_address_id: 'address-ded' }),
          });
        } else if (opts.phoneCheck) {
          await service.createOrder({
            fulfillment_method: 'pickup',
            payment_timing: opts.phoneCheck.timing ?? 'pay_now',
            ...(opts.phoneCheck.cash ? { payment_method: 'cash_at_pickup' } : {}),
            items: [{ business_inventory_id: 'inventory-ded-1', quantity: 2 }],
          }, 'fr-CA');
        } else await service.createOrder({
          fulfillment_method: 'delivery',
          payment_timing: 'pay_at_delivery',
          phone_number: '+237670000000',
          items: [{ business_inventory_id: 'inventory-ded-1', quantity: 2 }],
          delivery_address_id: 'address-ded',
          ...(opts.window ? { delivery_window: opts.window } : {}),
        });
      } catch (e) {
        error = e;
      }
      if (error === STOP) error = null;
      return {
        insertVars: insertVars as Record<string, unknown> | null,
        mobilePaymentInitiate: opts.cashDelivery?.mobileMoney ? mobileInit : undefined,
        error: error as GateError,
        evaluate,
        isEnabled,
        scheduleForOrder,
        coveredSlots,
        compensate,
        created,
        collectionFee,
        stripeCheckout,
        stripeIntent,
        walletFinalize,
      };
    }

    describe('phone requirement by payment source', () => {
      it.each([
        { name: 'Stripe card pickup', rail: 'stripe' as const, balance: 0 },
        { name: 'wallet-paid pickup', rail: 'mobile_money' as const, balance: 1000000 },
      ])('creates $name without a phone number', async ({ rail, balance }) => {
        const r = await place({
          flag: true,
          evaluate: () => NEARBY,
          phoneCheck: { rail, profilePhone: null, balance },
        });
        expect(r.error).toBeNull();
        expect(r.insertVars).toEqual(
          expect.objectContaining({
            paymentSource: rail === 'stripe' ? 'credit_card' : 'wallet',
          })
        );
      });

      it.each(['pay_now', 'pay_at_pickup'] as const)(
        'requires an unverified phone for Mobile Money %s',
        async (timing) => {
          const r = await place({
            flag: true,
            evaluate: () => NEARBY,
            phoneCheck: { rail: 'mobile_money', profilePhone: null, timing },
          });
          expect(r.insertVars).toBeNull();
          expect(r.error?.getStatus?.()).toBe(403);
          expect(r.error?.getResponse?.()).toEqual(
            expect.objectContaining({
              code: 'PHONE_NUMBER_REQUIRED',
              error: 'Ajoutez un numéro de téléphone pour passer votre commande.',
            })
          );
        }
      );

      it('creates a Cash at Pickup order for a buyer with no phone', async () => {
        const r = await place({
          flag: true,
          evaluate: () => NEARBY,
          phoneCheck: { rail: 'mobile_money', profilePhone: null, cash: true },
        });
        expect(r.error).toBeNull();
        expect(r.insertVars).toEqual(
          expect.objectContaining({ paymentSource: 'cash' })
        );
      });

      it('still blocks a suspended account with no phone from Cash at Pickup', async () => {
        const r = await place({
          flag: true,
          evaluate: () => NEARBY,
          phoneCheck: { rail: 'mobile_money', profilePhone: null, cash: true, strikeCount: 3 },
        });
        expect(r.insertVars).toBeNull();
        expect(r.error?.getResponse?.()).toEqual(
          expect.objectContaining({ error: 'CASH_PICKUP_DISABLED' })
        );
      });

      it('creates a Mobile Money pickup with a saved unverified phone', async () => {
        const r = await place({
          flag: true,
          evaluate: () => NEARBY,
          phoneCheck: {
            rail: 'mobile_money',
            profilePhone: '+237670000000',
            timing: 'pay_at_pickup',
          },
        });
        expect(r.error).toBeNull();
        expect(r.insertVars).toEqual(
          expect.objectContaining({ paymentSource: 'mobile_payment' })
        );
      });
    });

    describe('Cash at Delivery for Stripe-rail sellers', () => {
      const nearby = () => NEARBY;

      it.each([
        { name: 'regular item', c: { method: 'cash_at_delivery' as const } },
        { name: 'cooked food', c: { method: 'cash_at_delivery' as const, cooked: true } },
        { name: 'pay_now timing', c: { method: 'cash_at_delivery' as const, timing: 'pay_now' as const } },
        { name: 'generic deferred payment', c: { method: 'online' as const, timing: 'pay_at_delivery' as const } },
      ])('rejects payment at delivery ($name)', async ({ c }) => {
        const r = await place({
          flag: false, complete: true, evaluate: nearby, cashDelivery: c,
        });
        expect(r.insertVars).toBeNull();
        expect(r.error?.getResponse?.()).toEqual(expect.objectContaining({
          error: 'PAY_AT_DELIVERY_STRIPE_NOT_SUPPORTED',
        }));
        expect(r.stripeCheckout).not.toHaveBeenCalled();
        expect(r.stripeIntent).not.toHaveBeenCalled();
        expect(r.walletFinalize).not.toHaveBeenCalled();
      });

      it('still rejects generic non-cash pay at pickup', async () => {
        const r = await place({
          flag: false, evaluate: nearby,
          cashDelivery: { method: 'online', timing: 'pay_at_pickup', pickup: true },
        });
        expect(r.insertVars).toBeNull();
        expect(r.error?.getResponse?.()).toEqual(expect.objectContaining({
          error: 'PAY_AT_PICKUP_STRIPE_NOT_SUPPORTED',
        }));
      });

      it('still creates cash at pickup orders without a phone number', async () => {
        const r = await place({
          flag: false, evaluate: nearby,
          cashDelivery: { method: 'cash_at_pickup', timing: 'pay_at_pickup', pickup: true },
        });
        expect(r.error).toBeNull();
        expect(r.insertVars).toEqual(expect.objectContaining({
          paymentMethod: 'cash_at_pickup', paymentSource: 'cash',
        }));
      });

      it('creates cash at delivery orders for mobile-money sellers', async () => {
        const r = await place({
          flag: false, evaluate: nearby,
          cashDelivery: { method: 'cash_at_delivery', mobileMoney: true, price: 4000 },
        });
        expect(r.error).toBeNull();
        expect(r.insertVars).toEqual(expect.objectContaining({
          paymentMethod: 'cash_at_delivery',
          paymentSource: 'cash',
          paymentTiming: 'pay_at_delivery',
        }));
      });

      it.each([
        { name: 'regular item', extra: {} },
        { name: 'cooked food', extra: { cooked: true } },
        { name: 'pay-after-confirmation store', extra: { locationPayAtConfirm: true } },
        { name: 'pay-after-confirmation store with wallet balance', extra: { locationPayAtConfirm: true, balance: 1000000 } },
      ])('creates cash at delivery without a phone or Mobile Money request ($name)', async ({ extra }) => {
        const r = await place({
          flag: false, complete: true, evaluate: nearby,
          cashDelivery: { method: 'cash_at_delivery', mobileMoney: true, price: 4000, noPhone: true, ...extra },
        });
        expect(r.error).toBeNull();
        expect(r.insertVars).toEqual(expect.objectContaining({
          paymentMethod: 'cash_at_delivery',
          paymentSource: 'cash',
          paymentTiming: 'pay_at_delivery',
          payAfterMerchantConfirm: false,
        }));
        expect(r.created).not.toEqual(expect.objectContaining({ pay_after_merchant_confirm: true }));
        expect(r.mobilePaymentInitiate).not.toHaveBeenCalled();
        expect(r.walletFinalize).not.toHaveBeenCalled();
      });

      it('maps an older client pay-at-delivery request to unified pay on delivery without requiring a phone', async () => {
        const r = await place({
          flag: false, evaluate: nearby,
          cashDelivery: { method: 'online', timing: 'pay_at_delivery', mobileMoney: true, price: 4000, noPhone: true },
        });
        expect(r.error).toBeNull();
        expect(r.insertVars).toEqual(expect.objectContaining({
          paymentMethod: 'cash_at_delivery',
          paymentTiming: 'pay_at_delivery',
          paymentSource: 'cash',
          verifiedAgentDelivery: true,
        }));
        expect(r.mobilePaymentInitiate).not.toHaveBeenCalled();
      });

      it.each([
        { name: 'current client', method: 'cash_at_delivery' as const },
        { name: 'older client', method: 'online' as const },
      ])('enforces unified eligibility ($name)', async ({ method }) => {
        for (const [extra, error] of [
          [{ itemDisabled: true, noInternalAgent: true }, 'CASH_AT_DELIVERY_NO_INTERNAL_AGENT'],
          [{ itemDisabled: true, price: 40000 }, 'CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED'],
          [{ noInternalAgent: true }, 'CASH_AT_DELIVERY_NO_INTERNAL_AGENT'],
          [{ price: 40000 }, 'CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED'],
        ] as Array<[Record<string, unknown>, string]>) {
          const r = await place({
            flag: false, evaluate: nearby,
            cashDelivery: { method, timing: 'pay_at_delivery', mobileMoney: true, price: 4000, ...extra },
          });
          expect(r.insertVars).toBeNull();
          expect(r.error?.getResponse?.()).toEqual(expect.objectContaining({ error }));
        }
      });

      it.each([
        { name: 'current client', method: 'cash_at_delivery' as const },
        { name: 'older client', method: 'online' as const },
      ])('ignores the item pay-on-delivery switch for unified orders ($name)', async ({ method }) => {
        const r = await place({
          flag: false, evaluate: nearby,
          cashDelivery: { method, timing: 'pay_at_delivery', mobileMoney: true, price: 4000, itemDisabled: true },
        });
        expect(r.error).toBeNull();
        expect(r.insertVars).toEqual(expect.objectContaining({
          paymentTiming: 'pay_at_delivery',
          paymentMethod: 'cash_at_delivery',
        }));
        expect(r.mobilePaymentInitiate).not.toHaveBeenCalled();
      });

      it('keeps pay after confirmation for older clients ordering cooked food', async () => {
        const r = await place({
          flag: false, evaluate: nearby,
          cashDelivery: { method: 'online', timing: 'pay_at_delivery', mobileMoney: true, price: 4000, cooked: true },
        });
        expect(r.error).toBeNull();
        expect(r.insertVars).toEqual(expect.objectContaining({
          paymentTiming: 'pay_now',
          payAfterMerchantConfirm: true,
        }));
      });

      it('rejects diaspora cash delivery', async () => {
        const r = await place({
          flag: false, evaluate: nearby,
          cashDelivery: { method: 'cash_at_delivery', diaspora: true, mobileMoney: true },
        });
        expect(r.insertVars).toBeNull();
        expect(r.error?.getResponse?.()).toEqual(expect.objectContaining({
          error: 'CASH_AT_DELIVERY_DIASPORA_NOT_SUPPORTED',
        }));
      });
    });

    const isCoveredCtx = (ctx: EvalCtx) =>
      ctx.dedicated?.slotId === WINDOW.slot_id && ctx.dedicated?.preferredDate === WINDOW.preferred_date;

    it('scheduled window covered only by a dedicated agent -> order inserted with coverage_slot_key', async () => {
      const r = await place({
        flag: true,
        window: WINDOW,
        evaluate: (ctx) => (isCoveredCtx(ctx) ? COVERED : NO_AGENT),
      });
      expect(r.error).toBeNull();
      expect(r.insertVars).toEqual(expect.objectContaining({ coverageSlotKey: 'afternoon' }));
      expect(r.evaluate).toHaveBeenCalledTimes(2);
      // First pass is today's rules; the re-check carries the window, rail and this cart's subtotal.
      expect(r.evaluate.mock.calls[0][0].dedicated).toBeUndefined();
      expect(r.evaluate.mock.calls[1][0]).toEqual(
        expect.objectContaining({
          stage: 'place_order',
          businessLocationId: 'location-ded-1',
          dedicated: {
            slotId: 'slot-afternoon',
            preferredDate: '2026-10-20',
            rail: 'mobile_money',
            subtotal: 10000,
            currency: 'XAF',
          },
        })
      );
    });

    it('#594 PR 6: an order placed on dedicated coverage schedules its day-of slot reminder after the window', async () => {
      const r = await place({
        flag: true,
        window: WINDOW,
        complete: true,
        evaluate: (ctx) => (isCoveredCtx(ctx) ? COVERED : NO_AGENT),
      });
      expect(r.insertVars).toEqual(expect.objectContaining({ coverageSlotKey: 'afternoon' }));
      expect(r.scheduleForOrder).toHaveBeenCalledTimes(1);
      expect(r.scheduleForOrder).toHaveBeenCalledWith('order-ded-1');
    });

    it('#594 PR 6: an order with a nearby agent (no coverage_slot_key) schedules no slot reminder', async () => {
      const r = await place({ flag: true, window: WINDOW, complete: true, evaluate: () => NEARBY });
      expect(r.insertVars).toEqual(expect.objectContaining({ coverageSlotKey: null }));
      expect(r.scheduleForOrder).not.toHaveBeenCalled();
    });

    it('QA #605 N1: a window preflight did not offer gets no dedicated pass and is refused', async () => {
      for (const offered of [[], [{ slot_id: WINDOW.slot_id, date: '2026-10-25' }], [{ slot_id: 'slot-morning', date: WINDOW.preferred_date }]]) {
        const r = await place({
          flag: true,
          window: WINDOW,
          offered,
          evaluate: (ctx) => (isCoveredCtx(ctx) ? COVERED : NO_AGENT),
        });
        expect(r.insertVars).toBeNull();
        expect(r.error?.getStatus?.()).toBeGreaterThanOrEqual(400);
        expect(r.evaluate.mock.calls.every(([ctx]) => ctx.dedicated === undefined)).toBe(true);
      }
    });

    it('QA #605 N1: the offered check uses this cart (location, market, rail, subtotal)', async () => {
      const r = await place({ flag: true, window: WINDOW, evaluate: (ctx) => (isCoveredCtx(ctx) ? COVERED : NO_AGENT) });
      expect(r.coveredSlots).toHaveBeenCalledWith(
        expect.objectContaining({ locationId: 'location-ded-1', country: 'CM', state: 'Littoral', rail: 'mobile_money', subtotal: 10000, currency: 'XAF' })
      );
    });

    it('QA #605 N2: the window insert failing for a coverage-only order fails the create and compensates it', async () => {
      const r = await place({ flag: true, window: WINDOW, windowFails: true, evaluate: (ctx) => (isCoveredCtx(ctx) ? COVERED : NO_AGENT) });
      expect(r.insertVars).toEqual(expect.objectContaining({ coverageSlotKey: 'afternoon' }));
      expect(r.error?.getStatus?.()).toBe(503);
      expect(r.error?.getResponse?.()).toMatchObject({ code: 'dedicated_window_failed' });
      expect(r.compensate).toHaveBeenCalledWith('order-ded-1', 'Create failed: dedicated coverage window', { allowPendingUnpaid: true });
    });

    it('QA #605 N2: with a nearby agent a window failure keeps today\'s behaviour (no dedicated refusal)', async () => {
      const r = await place({ flag: true, window: WINDOW, windowFails: true, evaluate: () => NEARBY });
      expect(r.insertVars).toEqual(expect.objectContaining({ coverageSlotKey: null }));
      expect(JSON.stringify(r.error?.getResponse?.() ?? null)).not.toContain('dedicated_window_failed');
      // Reached the old "mark scheduled" fallback (the spec stops there).
      expect(hasuraSystemService.executeMutation.mock.calls.some(([q]) => String(q).includes('mutation MarkOrderTimingScheduled'))).toBe(true);
      expect(r.compensate).not.toHaveBeenCalledWith('order-ded-1', 'Create failed: dedicated coverage window', expect.anything());
    });

    it('the insert mutation writes coverage_slot_key', async () => {
      const r = await place({ flag: true, window: WINDOW, evaluate: (ctx) => (isCoveredCtx(ctx) ? COVERED : NO_AGENT) });
      const insertQuery = hasuraSystemService.executeMutation.mock.calls.find(([q]) =>
        String(q).includes('mutation CreateOrderWithItems')
      )?.[0] as string;
      expect(r.insertVars).not.toBeNull();
      expect(insertQuery).toContain('coverage_slot_key: $coverageSlotKey');
    });

    it('scheduled window nobody covers -> 400 DELIVERY_UNAVAILABLE, no insert', async () => {
      const r = await place({ flag: true, window: WINDOW, evaluate: () => NO_AGENT });
      expect(r.insertVars).toBeNull();
      expect(r.error?.getStatus?.()).toBe(400);
      expect(r.error?.getResponse?.()).toMatchObject({ error: 'DELIVERY_UNAVAILABLE' });
      expect(r.evaluate).toHaveBeenCalledTimes(2);
    });

    it('ASAP with only dedicated coverage stays DELIVERY_UNAVAILABLE (no dedicated re-check)', async () => {
      const r = await place({ flag: true, window: null, evaluate: (ctx) => (ctx.dedicated ? COVERED : NO_AGENT) });
      expect(r.insertVars).toBeNull();
      expect(r.error?.getResponse?.()).toMatchObject({ error: 'DELIVERY_UNAVAILABLE' });
      expect(r.evaluate).toHaveBeenCalledTimes(1);
      expect(r.evaluate.mock.calls[0][0].dedicated).toBeUndefined();
    });

    it('a window with a slot but no date is not a scheduled window for coverage', async () => {
      const r = await place({
        flag: true,
        window: { slot_id: 'slot-afternoon', preferred_date: '' },
        evaluate: (ctx) => (ctx.dedicated ? COVERED : NO_AGENT),
      });
      expect(r.error?.getResponse?.()).toMatchObject({ error: 'DELIVERY_UNAVAILABLE' });
      expect(r.evaluate).toHaveBeenCalledTimes(1);
    });

    it('flag off: scheduled window with no nearby agent is rejected exactly as before', async () => {
      const r = await place({ flag: false, window: WINDOW, evaluate: (ctx) => (ctx.dedicated ? COVERED : NO_AGENT) });
      expect(r.insertVars).toBeNull();
      expect(r.error?.getResponse?.()).toMatchObject({ error: 'DELIVERY_UNAVAILABLE' });
      expect(r.evaluate).toHaveBeenCalledTimes(1);
      expect(r.evaluate.mock.calls[0][0].dedicated).toBeUndefined();
    });

    it('flag off: an available delivery order inserts coverage_slot_key null', async () => {
      const r = await place({ flag: false, window: WINDOW, evaluate: () => NEARBY });
      expect(r.error).toBeNull();
      expect(r.insertVars).toEqual(expect.objectContaining({ coverageSlotKey: null }));
      expect(r.evaluate).toHaveBeenCalledTimes(1);
    });

    it('nearby agent: one evaluation, no coverage_slot_key', async () => {
      const r = await place({ flag: true, window: WINDOW, evaluate: (ctx) => (ctx.dedicated ? COVERED : NEARBY) });
      expect(r.error).toBeNull();
      expect(r.insertVars).toEqual(expect.objectContaining({ coverageSlotKey: null }));
      expect(r.evaluate).toHaveBeenCalledTimes(1);
    });

    it('failure other than "no agent nearby" (e.g. service area off) is rejected at once', async () => {
      const r = await place({
        flag: true,
        window: WINDOW,
        evaluate: (ctx) =>
          ctx.dedicated
            ? COVERED
            : { available: false, estimatedDeliveryMinutes: null, reason: 'SERVICE_AREA_DISABLED', ruleId: 'service-area-enabled' },
      });
      expect(r.insertVars).toBeNull();
      expect(r.error?.getResponse?.()).toMatchObject({ error: 'DELIVERY_UNAVAILABLE' });
      expect(r.evaluate).toHaveBeenCalledTimes(1);
    });

    it('one checkout.delivery_availability per create: the deferred pass defers its log, the re-check logs', async () => {
      const r = await place({ flag: true, window: WINDOW, evaluate: (ctx) => (isCoveredCtx(ctx) ? COVERED : NO_AGENT) });
      expect(r.evaluate).toHaveBeenCalledTimes(2);
      expect(r.evaluate.mock.calls[0][1]).toEqual({ deferLogFor: 'NO_ELIGIBLE_AGENT' });
      expect(r.evaluate.mock.calls[1][1]).toEqual({});
    });

    it('a pass that cannot be deferred (ASAP) logs as before', async () => {
      const r = await place({ flag: true, window: null, evaluate: () => NEARBY });
      expect(r.evaluate).toHaveBeenCalledTimes(1);
      expect(r.evaluate.mock.calls[0][1]).toEqual({});
    });

    it('an uncovered window is refused before the wallet account, phone registry and delivery-fee lookups', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const loose = service as any;
      const chargePhone = jest.spyOn(loose, 'resolveCheckoutChargePhone');
      chargePhone.mockClear();
      hasuraSystemService.getAccount.mockClear();
      const r = await place({ flag: true, window: WINDOW, evaluate: () => NO_AGENT });
      expect(r.error?.getResponse?.()).toMatchObject({ error: 'DELIVERY_UNAVAILABLE' });
      expect(hasuraSystemService.getAccount).not.toHaveBeenCalled();
      expect(chargePhone).not.toHaveBeenCalled();
      expect(loose.calculateItemDeliveryFee).not.toHaveBeenCalled();
    });

    it('a covered window then runs those lookups (control for the test above)', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const loose = service as any;
      const chargePhone = jest.spyOn(loose, 'resolveCheckoutChargePhone');
      chargePhone.mockClear();
      hasuraSystemService.getAccount.mockClear();
      const r = await place({ flag: true, window: WINDOW, evaluate: (ctx) => (isCoveredCtx(ctx) ? COVERED : NO_AGENT) });
      expect(r.error).toBeNull();
      expect(hasuraSystemService.getAccount).toHaveBeenCalled();
      expect(chargePhone).toHaveBeenCalled();
      expect(loose.calculateItemDeliveryFee).toHaveBeenCalled();
    });

    it('DELIVERY_AVAILABILITY_ENFORCE=false: uncovered window still places, without coverage_slot_key', async () => {
      configService.get.mockImplementation((key: string) =>
        key === 'deliveryAvailability' ? { enforceEnabled: false } : undefined
      );
      const r = await place({ flag: true, window: WINDOW, evaluate: () => NO_AGENT });
      expect(r.error).toBeNull();
      expect(r.insertVars).toEqual(expect.objectContaining({ coverageSlotKey: null }));
    });
  });

  describe('captureStripeAuthorizedOrderIfNeeded', () => {
    const authorizedPickup = {
      id: 'order-123',
      order_number: 'ORD-1001',
      payment_timing: 'pay_now',
      payment_source: 'credit_card',
      payment_status: 'authorized',
      fulfillment_method: 'pickup',
      total_amount: 80,
      pre_tax_total: 80,
    };

    beforeEach(() => {
      stripeCaptureService.captureOrderPaymentIntent.mockResolvedValue({
        success: true,
        captured: true,
      });
      jest
        .spyOn(service as any, 'finalizeStripeCapturedOrderPayment')
        .mockResolvedValue(undefined);
    });

    it('omits captureAmount for native pickup so Stripe Tax is collected', async () => {
      await (service as any).captureStripeAuthorizedOrderIfNeeded(authorizedPickup);

      expect(stripeCaptureService.captureOrderPaymentIntent).toHaveBeenCalledWith({
        orderId: 'order-123',
        orderNumber: 'ORD-1001',
      });
    });

    it('omits captureAmount for delivery so the full authorization is captured', async () => {
      await (service as any).captureStripeAuthorizedOrderIfNeeded({
        ...authorizedPickup,
        fulfillment_method: 'delivery',
      });

      expect(stripeCaptureService.captureOrderPaymentIntent).toHaveBeenCalledWith({
        orderId: 'order-123',
        orderNumber: 'ORD-1001',
      });
    });

    it('passes a reduced captureAmount after switch-to-pickup waived delivery', async () => {
      await (service as any).captureStripeAuthorizedOrderIfNeeded({
        ...authorizedPickup,
        total_amount: 80,
        pre_tax_total: 100,
      });

      expect(stripeCaptureService.captureOrderPaymentIntent).toHaveBeenCalledWith({
        orderId: 'order-123',
        orderNumber: 'ORD-1001',
        captureAmount: 80,
      });
    });

    it('does not capture Stripe when order was already paid from wallet', async () => {
      await (service as any).captureStripeAuthorizedOrderIfNeeded({
        ...authorizedPickup,
        payment_source: 'wallet',
        payment_status: 'paid',
      });

      expect(stripeCaptureService.captureOrderPaymentIntent).not.toHaveBeenCalled();
    });
  });

  describe.skip('pickUpOrder errors', () => {
    const assignedOrder = {
      ...mockOrder,
      current_status: 'assigned_to_agent',
      assigned_agent_id: 'agent-123',
    };

    it('should throw error if user is not an agent', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);

      await expect(
        service.pickUpOrder({ orderId: 'order-123' })
      ).rejects.toThrow(
        new HttpException(
          'Only agent users can pick up orders',
          HttpStatus.FORBIDDEN
        )
      );
    });

    it('should throw error if order is not assigned to agent', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...assignedOrder,
          assigned_agent_id: 'different-agent',
        },
      });

      await expect(
        service.pickUpOrder({ orderId: 'order-123' })
      ).rejects.toThrow(
        new HttpException(
          'Only the assigned agent can pick up this order',
          HttpStatus.FORBIDDEN
        )
      );
    });
  });

  describe.skip('pickUpOrderBatch', () => {
    it('should pick up multiple orders successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...mockOrder,
          current_status: 'assigned_to_agent',
          assigned_agent_id: 'agent-123',
        },
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'picked_up',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.pickUpOrderBatch({
        orderIds: ['order-123', 'order-456'],
        notes: 'Batch pick up',
      });

      expect(result.success).toBe(true);
      expect(result.results).toHaveLength(2);
      expect(result.results.every((r) => r.success)).toBe(true);
    });

    it('should return partial success when some orders fail', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery
        .mockResolvedValueOnce({
          orders_by_pk: {
            ...mockOrder,
            current_status: 'assigned_to_agent',
            assigned_agent_id: 'agent-123',
          },
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            ...mockOrder,
            current_status: 'assigned_to_agent',
            assigned_agent_id: 'different-agent',
          },
        });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'picked_up',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.pickUpOrderBatch({
        orderIds: ['order-123', 'order-456'],
        notes: 'Batch pick up',
      });

      expect(result.success).toBe(true);
      expect(result.results).toHaveLength(2);
      expect(result.results.filter((r) => r.success)).toHaveLength(1);
      expect(result.results.filter((r) => !r.success)).toHaveLength(1);
    });
  });

  describe.skip('startTransit', () => {
    it('should start transit successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...mockOrder,
          current_status: 'picked_up',
          assigned_agent_id: 'agent-123',
        },
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'in_transit',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.startTransit({
        orderId: 'order-123',
        notes: 'Started transit to customer',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('in_transit');
    });
  });

  describe.skip('startTransitBatch', () => {
    it('should start transit for multiple orders successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...mockOrder,
          current_status: 'picked_up',
          assigned_agent_id: 'agent-123',
        },
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'in_transit',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.startTransitBatch({
        orderIds: ['order-123', 'order-456'],
        notes: 'Batch start transit',
      });

      expect(result.success).toBe(true);
      expect(result.results).toHaveLength(2);
      expect(result.results.every((r) => r.success)).toBe(true);
    });
  });

  describe.skip('outForDelivery', () => {
    it('should mark as out for delivery successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...mockOrder,
          current_status: 'in_transit',
          assigned_agent_id: 'agent-123',
        },
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'out_for_delivery',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.outForDelivery({
        orderId: 'order-123',
        notes: 'Arrived at customer location',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('out_for_delivery');
    });
  });

  describe.skip('outForDeliveryBatch', () => {
    it('should mark multiple orders as out for delivery successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...mockOrder,
          current_status: 'in_transit',
          assigned_agent_id: 'agent-123',
        },
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'out_for_delivery',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.outForDeliveryBatch({
        orderIds: ['order-123', 'order-456'],
        notes: 'Batch out for delivery',
      });

      expect(result.success).toBe(true);
      expect(result.results).toHaveLength(2);
      expect(result.results.every((r) => r.success)).toBe(true);
    });
  });

  describe.skip('deliverOrder', () => {
    it('should deliver order successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...mockOrder,
          current_status: 'out_for_delivery',
          assigned_agent_id: 'agent-123',
        },
      });
      hasuraSystemService.executeQuery.mockResolvedValue({
        accounts: [mockAgentAccount],
      });
      hasuraSystemService.executeMutation.mockResolvedValue({
        affected_rows: 1,
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'delivered',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.deliverOrder({
        orderId: 'order-123',
        notes: 'Delivered to customer',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('delivered');
    });
  });

  describe.skip('deliverOrderBatch', () => {
    it('should deliver multiple orders successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...mockOrder,
          current_status: 'out_for_delivery',
          assigned_agent_id: 'agent-123',
        },
      });
      hasuraSystemService.executeQuery.mockResolvedValue({
        accounts: [mockAgentAccount],
      });
      hasuraSystemService.executeMutation.mockResolvedValue({
        affected_rows: 1,
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'delivered',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.deliverOrderBatch({
        orderIds: ['order-123', 'order-456'],
        notes: 'Batch deliver',
      });

      expect(result.success).toBe(true);
      expect(result.results).toHaveLength(2);
      expect(result.results.every((r) => r.success)).toBe(true);
    });
  });

  describe.skip('failDelivery', () => {
    it('should mark delivery as failed successfully', async () => {
      const mockFailedOrder = {
        ...mockOrder,
        current_status: 'out_for_delivery',
        assigned_agent_id: 'agent-123',
        assigned_agent: { user_id: 'agent-123' },
        client: { user_id: 'client-456' },
      };

      const mockOrderHold = {
        id: 'hold-123',
        client_hold_amount: 100.0,
        agent_hold_amount: 80.0,
      };

      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: mockFailedOrder,
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockFailedOrder,
        current_status: 'failed',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      // Mock the getOrCreateOrderHold method
      jest
        .spyOn(service as any, 'getOrCreateOrderHold')
        .mockResolvedValue(mockOrderHold);

      // Mock hasuraSystemService.getAccount for both agent and client
      hasuraSystemService.getAccount
        .mockResolvedValueOnce({
          id: 'agent-account-123',
          available_balance: 1000.0,
        })
        .mockResolvedValueOnce({
          id: 'client-account-123',
          available_balance: 1000.0,
        });

      const result = await service.failDelivery({
        orderId: 'order-123',
        notes: 'Customer not available',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('failed');

      // Verify that both agent and client hold release transactions were registered
      expect(accountsService.registerTransaction).toHaveBeenCalledWith({
        accountId: 'agent-account-123',
        amount: 80.0,
        transactionType: 'release',
        memo: 'Hold released for order ORD-20241201-000001',
        referenceId: 'order-123',
      });

      expect(accountsService.registerTransaction).toHaveBeenCalledWith({
        accountId: 'client-account-123',
        amount: 100.0,
        transactionType: 'release',
        memo: 'Hold released for order ORD-20241201-000001',
        referenceId: 'order-123',
      });
    });
  });

  describe.skip('cancelOrder', () => {
    it('should cancel order successfully', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...mockOrder, current_status: 'pending' },
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'cancelled',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.cancelOrder({
        orderId: 'order-123',
        notes: 'Cancelled by business',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('cancelled');
    });

    it('should throw error if order cannot be cancelled', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...mockOrder, current_status: 'delivered' },
      });

      await expect(
        service.cancelOrder({ orderId: 'order-123' })
      ).rejects.toThrow(
        new HttpException(
          'Cannot cancel order in delivered status',
          HttpStatus.BAD_REQUEST
        )
      );
    });

    it('should allow business to cancel deferred uncollected order after handoff', async () => {
      const deferredOrder = {
        ...mockOrder,
        current_status: 'out_for_delivery',
        payment_status: 'pending',
        payment_timing: 'pay_at_delivery',
        assigned_agent_id: 'agent-123',
      };

      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: deferredOrder,
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...deferredOrder,
        current_status: 'cancelled',
      });

      const result = await service.cancelOrder({
        orderId: 'order-123',
        notes: 'Customer did not pay at delivery',
      });

      expect(result.success).toBe(true);
      expect(orderStatusService.updateOrderStatus).toHaveBeenCalledWith(
        'order-123',
        'cancelled'
      );
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          status: 'cancelled',
          changedByType: 'business',
        })
      );
    });

    it('should not allow business to cancel late orders after payment collection', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...mockOrder,
          current_status: 'out_for_delivery',
          payment_status: 'paid',
          payment_timing: 'pay_at_delivery',
        },
      });

      await expect(
        service.cancelOrder({ orderId: 'order-123' })
      ).rejects.toThrow(
        new HttpException(
          'Cannot cancel order in out_for_delivery status. Orders can only be cancelled before pickup by delivery agent.',
          HttpStatus.BAD_REQUEST
        )
      );
      expect(orderStatusService.updateOrderStatus).not.toHaveBeenCalled();
    });

    it('should allow client to cancel their own order in pending status', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...mockOrder, current_status: 'pending' },
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'cancelled',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.cancelOrder({
        orderId: 'order-123',
        notes: 'Cancelled by client',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('cancelled');
    });

    it('should release client hold when order is cancelled', async () => {
      const mockOrderWithHold = {
        ...mockOrder,
        current_status: 'pending',
        client: { user_id: 'client-456' },
        assigned_agent: null,
      };

      const mockOrderHold = {
        id: 'hold-123',
        client_hold_amount: 100.0,
        agent_hold_amount: 0,
      };

      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: mockOrderWithHold,
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrderWithHold,
        current_status: 'cancelled',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      // Mock the getOrCreateOrderHold method
      jest
        .spyOn(service as any, 'getOrCreateOrderHold')
        .mockResolvedValue(mockOrderHold);

      // Mock hasuraSystemService.getAccount for client
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'client-account-123',
        available_balance: 1000.0,
      });

      const result = await service.cancelOrder({
        orderId: 'order-123',
        notes: 'Cancelled by client',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('cancelled');

      // Verify that client hold release transaction was registered
      expect(accountsService.registerTransaction).toHaveBeenCalledWith({
        accountId: 'client-account-123',
        amount: 100.0,
        transactionType: 'release',
        memo: 'Hold released for order ORD-20241201-000001',
        referenceId: 'order-123',
      });
    });

    it('should release both agent and client holds when assigned order is cancelled', async () => {
      const mockOrderWithAgentAndHold = {
        ...mockOrder,
        current_status: 'assigned_to_agent',
        client: { user_id: 'client-456' },
        assigned_agent: { user_id: 'agent-123' },
        assigned_agent_id: 'agent-123',
      };

      const mockOrderHold = {
        id: 'hold-123',
        client_hold_amount: 100.0,
        agent_hold_amount: 80.0,
      };

      hasuraUserService.getUser.mockResolvedValue(mockUser); // Business user cancelling
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: mockOrderWithAgentAndHold,
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrderWithAgentAndHold,
        current_status: 'cancelled',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      // Mock the getOrCreateOrderHold method
      jest
        .spyOn(service as any, 'getOrCreateOrderHold')
        .mockResolvedValue(mockOrderHold);

      // Mock hasuraSystemService.getAccount for both agent and client
      hasuraSystemService.getAccount
        .mockResolvedValueOnce({
          id: 'agent-account-123',
          available_balance: 1000.0,
        })
        .mockResolvedValueOnce({
          id: 'client-account-123',
          available_balance: 1000.0,
        });

      const result = await service.cancelOrder({
        orderId: 'order-123',
        notes: 'Cancelled by business',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('cancelled');

      // Verify that agent hold release transaction was registered
      expect(accountsService.registerTransaction).toHaveBeenCalledWith({
        accountId: 'agent-account-123',
        amount: 80.0,
        transactionType: 'release',
        memo: 'Hold released for order ORD-20241201-000001',
        referenceId: 'order-123',
      });

      // Verify that client hold release transaction was registered
      expect(accountsService.registerTransaction).toHaveBeenCalledWith({
        accountId: 'client-account-123',
        amount: 100.0,
        transactionType: 'release',
        memo: 'Hold released for order ORD-20241201-000001',
        referenceId: 'order-123',
      });
    });

    it('should allow client to cancel their own order in confirmed status', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...mockOrder, current_status: 'confirmed' },
      });
      orderStatusService.updateOrderStatus.mockResolvedValue({
        ...mockOrder,
        current_status: 'cancelled',
      });
      hasuraUserService.executeMutation.mockResolvedValue({ affected_rows: 1 });

      const result = await service.cancelOrder({
        orderId: 'order-123',
        notes: 'Changed my mind',
      });

      expect(result.success).toBe(true);
      expect(result.order.current_status).toBe('cancelled');
    });

    it('should not allow client to cancel order in preparing status', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...mockOrder, current_status: 'preparing' },
      });

      await expect(
        service.cancelOrder({ orderId: 'order-123' })
      ).rejects.toThrow(
        new HttpException(
          'Cannot cancel order in preparing status',
          HttpStatus.BAD_REQUEST
        )
      );
    });

    it('should not allow client to cancel order that does not belong to them', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...mockOrder,
          client_id: 'different-client',
          current_status: 'pending',
        },
      });

      await expect(
        service.cancelOrder({ orderId: 'order-123' })
      ).rejects.toThrow(
        new HttpException(
          'Unauthorized to cancel this order',
          HttpStatus.FORBIDDEN
        )
      );
    });

    it('should not allow non-business and non-client users to cancel orders', async () => {
      const mockInvalidUser = {
        ...mockUser,
        business: null,
        client: null,
      };
      hasuraUserService.getUser.mockResolvedValue(mockInvalidUser);

      await expect(
        service.cancelOrder({ orderId: 'order-123' })
      ).rejects.toThrow(
        new HttpException(
          'Only business users and clients can cancel orders',
          HttpStatus.FORBIDDEN
        )
      );
    });
  });

  describe('refundOrder', () => {
    it('should reject deprecated direct refund endpoint', async () => {
      await expect(
        service.refundOrder({
          orderId: 'order-123',
          notes: 'Refunded due to customer complaint',
        })
      ).rejects.toThrow(
        new HttpException(
          'Direct refunds via this endpoint are disabled. Clients should submit a refund request; admins should use POST /admin/refunds/force.',
          HttpStatus.GONE
        )
      );
    });
  });

  describe.skip('helper methods', () => {
    it('should aggregate duplicate inventory lines when updating reservations', async () => {
      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({
          business_inventory: [
            { id: 'inventory-123', reserved_quantity: 2, quantity: 10 },
          ],
        })
        .mockResolvedValueOnce({
          update_business_inventory_by_pk: {
            id: 'inventory-123',
            reserved_quantity: 7,
            quantity: 10,
          },
        });

      await service.updateReservedQuantities(
        [
          { business_inventory_id: 'inventory-123', quantity: 3 },
          { business_inventory_id: 'inventory-123', quantity: 2 },
        ],
        'increment'
      );

      expect(hasuraSystemService.executeQuery).toHaveBeenCalledTimes(2);
      expect(hasuraSystemService.executeQuery).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('mutation UpdateReservedQuantity'),
        { id: 'inventory-123', reservedQuantity: 7 }
      );
    });

    it('should get order details correctly', async () => {
      hasuraUserService.executeQuery.mockResolvedValue({
        orders_by_pk: mockOrder,
      });

      const result = await (service as any).getOrderDetails('order-123');

      expect(result).toEqual(mockOrder);
      expect(hasuraUserService.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('query GetOrder'),
        { orderId: 'order-123' }
      );
    });

    it('should place hold on account correctly', async () => {
      hasuraSystemService.executeMutation.mockResolvedValue({
        affected_rows: 1,
      });

      await (service as any).placeHoldOnAccount(
        'account-123',
        80.0,
        'Hold for order ORD-123',
        'order-123'
      );

      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation PlaceHold'),
        {
          accountId: 'account-123',
          amount: 80.0,
          memo: 'Hold for order ORD-123',
          referenceId: 'order-123',
        }
      );
    });
  });

  describe('order settlement numerics', () => {
    it('updateOrderHold coerces NaN delivery_fees to 0 for GraphQL numeric', async () => {
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_order_holds_by_pk: { id: 'hold-1' },
      });

      await service.updateOrderHold('hold-1', { delivery_fees: Number.NaN });

      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation UpdateOrderHold'),
        {
          orderHoldId: 'hold-1',
          _set: { delivery_fees: 0 },
        }
      );
    });

    it('finalizeClientOrderPayment throws when the wallet hold fails', async () => {
      accountsService.registerTransaction.mockResolvedValue({
        success: false,
        error: 'Insufficient funds for this transaction',
      });

      await expect(
        (service as any).finalizeClientOrderPayment(
          {
            id: 'order-123',
            order_number: 'ORD-1',
            payment_status: 'pending',
            subtotal: 300,
            total_amount: 300,
            base_delivery_fee: 0,
            per_km_delivery_fee: 0,
          },
          'account-1'
        )
      ).rejects.toThrow(/Insufficient funds/i);
    });

    it('S-2: finalizeClientOrderPayment releases the hold and does not emit paid when a cancel won the race', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      const updateOrderHoldSpy = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' });
      accountsService.registerTransaction.mockResolvedValue({ success: true });
      jest
        .spyOn(service as any, 'markOrderPaidAfterPaymentFinalize')
        .mockResolvedValue(false);
      // 300 held, nothing released yet
      jest
        .spyOn(service as any, 'sumHoldAmountForOrder')
        .mockImplementation(async (_a: string, _o: string, type = 'hold') =>
          type === 'hold' ? 300 : 0
        );
      const emitSpy = jest
        .spyOn(service as any, 'emitOrderPaid')
        .mockImplementation(() => undefined);

      await (service as any).finalizeClientOrderPayment(
        {
          id: 'order-123',
          order_number: 'ORD-1',
          current_status: 'confirmed',
          payment_status: 'pending',
          subtotal: 300,
          total_amount: 300,
          base_delivery_fee: 0,
          per_km_delivery_fee: 0,
        },
        'account-1'
      );

      expect(emitSpy).not.toHaveBeenCalled();
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          accountId: 'account-1',
          amount: 300,
          transactionType: 'release',
          referenceId: 'order-123',
        })
      );
      expect(updateOrderHoldSpy).toHaveBeenLastCalledWith('hold-1', {
        client_hold_amount: 0,
        delivery_fees: 0,
        status: 'cancelled',
      });
    });

    it('S-2: paid-mark is a conditional update on a live order (never overwrites a cancel)', async () => {
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_orders: { affected_rows: 0 },
      });
      const ok = await (service as any).markOrderPaidAfterPaymentFinalize(
        'order-123',
        'confirmed'
      );
      expect(ok).toBe(false);
      const [mutation] = hasuraSystemService.executeMutation.mock.calls[0];
      expect(String(mutation)).toContain('current_status: { _nin: [cancelled, failed, refunded] }');
    });

    it('S-2: pending_payment -> pending+paid is CAS on pending_payment and reports a lost race', async () => {
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_orders: { affected_rows: 0 },
      });
      const ok = await (service as any).markOrderPaidAfterPaymentFinalize(
        'order-123',
        'pending_payment'
      );
      expect(ok).toBe(false);
      const [mutation] = hasuraSystemService.executeMutation.mock.calls[0];
      expect(String(mutation)).toContain('current_status: { _eq: pending_payment }');
    });

    it('S-3: the global kill switch is read without a null country filter and honours a true row', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        application_configurations: [{ boolean_value: true }],
      });
      const on = await (service as any).isPayAfterLocationFlagEnabled();
      expect(on).toBe(true);
      const [query, vars] = hasuraSystemService.executeQuery.mock.calls[0];
      expect(String(query)).not.toContain('$countryCode');
      expect(vars).toEqual({ configKey: 'pay_after_confirm_location_flag_enabled' });

      hasuraSystemService.executeQuery.mockResolvedValue({
        application_configurations: [],
      });
      expect(await (service as any).isPayAfterLocationFlagEnabled()).toBe(false);
      hasuraSystemService.executeQuery.mockRejectedValue(new Error('boom'));
      expect(await (service as any).isPayAfterLocationFlagEnabled()).toBe(false);
    });

    it('S-6: concurrent pay-after MoMo initiations send only one prompt', async () => {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const once = jest
        .spyOn(service as any, 'initiateCookedFoodMomoAfterConfirmOnce')
        .mockImplementation(async () => {
          await gate;
        });
      const order = { id: 'order-123', order_number: 'ORD-1' };
      const a = (service as any).initiateCookedFoodMomoAfterConfirm(order, 'order-123');
      const b = (service as any).initiateCookedFoodMomoAfterConfirm(order, 'order-123');
      release();
      await Promise.all([a, b]);
      expect(once).toHaveBeenCalledTimes(1);
      // and the guard is cleared afterwards
      await (service as any).initiateCookedFoodMomoAfterConfirm(order, 'order-123');
      expect(once).toHaveBeenCalledTimes(2);
    });

    it('S-11: any scheduled window (slot or preferred date) is rejected for cooked food', () => {
      const inv = [{ item: { is_cooked_food: true } }];
      expect(() =>
        (service as any).assertCookedFoodAsapOnly(inv, {
          preferred_date: '2026-10-05',
        })
      ).toThrow();
      expect(() =>
        (service as any).assertCookedFoodAsapOnly(inv, { slot_id: 's1' })
      ).toThrow();
      expect(() =>
        (service as any).assertCookedFoodAsapOnly(inv, null)
      ).not.toThrow();
    });

    it('processClaimOrderPayment reverts assignment when the agent hold fails', async () => {
      accountsService.registerTransaction.mockResolvedValue({
        success: false,
        error: 'Insufficient funds for this transaction',
      });
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          id: 'order-123',
          order_number: 'ORD-1',
          assigned_agent_id: null,
        });
      hasuraSystemService.getAccountById = jest.fn().mockResolvedValue({
        id: 'account-1',
        user_id: 'agent-123',
      });
      hasuraSystemService.getUserById = jest.fn().mockResolvedValue({
        ...mockAgentUser,
        personas: ['agent'],
      });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      const updateHold = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' } as any);
      const assign = jest
        .spyOn(service as any, 'assignOrderToAgent')
        .mockResolvedValue({});
      const revert = jest
        .spyOn(service as any, 'revertOrderAssignment')
        .mockResolvedValue(undefined);

      await expect(
        service.processClaimOrderPayment({
          entity_id: 'ORD-1',
          account_id: 'account-1',
          amount: 8000,
          currency: 'XAF',
        })
      ).rejects.toThrow(/Insufficient funds/i);

      expect(assign).toHaveBeenCalled();
      expect(revert).toHaveBeenCalledWith('order-123');
      expect(updateHold).not.toHaveBeenCalled();
    });

    it('processClaimOrderPayment does not hold when another agent already has the order', async () => {
      const requireOrder = jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValueOnce({
          id: 'order-123',
          order_number: 'ORD-1',
          assigned_agent_id: null,
        })
        .mockResolvedValueOnce({
          id: 'order-123',
          order_number: 'ORD-1',
          assigned_agent_id: 'other-agent',
        });
      hasuraSystemService.getAccountById = jest.fn().mockResolvedValue({
        id: 'account-1',
        user_id: 'agent-123',
      });
      hasuraSystemService.getUserById = jest.fn().mockResolvedValue({
        ...mockAgentUser,
        personas: ['agent'],
      });
      jest
        .spyOn(service as any, 'assignOrderToAgent')
        .mockRejectedValue(
          new HttpException(
            { message: 'taken', error: 'ALREADY_ASSIGNED' },
            HttpStatus.CONFLICT
          )
        );
      const updateHold = jest.spyOn(service, 'updateOrderHold');
      const db = module.get(MobilePaymentsDatabaseService) as {
        updateTransaction: jest.Mock;
      };

      await service.processClaimOrderPayment({
        id: 'tx-claim-1',
        entity_id: 'ORD-1',
        account_id: 'account-1',
        amount: 8000,
        currency: 'XAF',
      });

      expect(requireOrder).toHaveBeenCalledTimes(2);
      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
      expect(updateHold).not.toHaveBeenCalled();
      expect(db.updateTransaction).toHaveBeenCalledWith('tx-claim-1', {
        error_code: 'CLAIM_ORDER_TAKEN',
        error_message: 'This order was assigned to another agent',
      });
    });

    it('processClaimOrderPayment holds on a fresh assignment even if an earlier hold row exists', async () => {
      jest.spyOn(service as any, 'requireOrderDetailsByNumber').mockResolvedValue({
        id: 'order-123',
        order_number: 'ORD-1',
        assigned_agent_id: null,
      });
      hasuraSystemService.getAccountById = jest.fn().mockResolvedValue({
        id: 'account-1',
        user_id: 'agent-123',
      });
      hasuraSystemService.getUserById = jest.fn().mockResolvedValue({
        ...mockAgentUser,
        personas: ['agent'],
      });
      // Agent claimed, dropped (hold released) and is re-claiming via top-up.
      accountsService.hasTransactionForReference.mockResolvedValue(true);
      accountsService.registerTransaction.mockResolvedValue({ success: true });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      jest.spyOn(service, 'updateOrderHold').mockResolvedValue({ id: 'hold-1' } as any);
      jest.spyOn(service as any, 'assignOrderToAgent').mockResolvedValue({});
      jest.spyOn(service as any, 'createStatusHistoryEntry').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'onOrderAssignedToAgent').mockResolvedValue(undefined);

      await service.processClaimOrderPayment({
        id: 'tx-claim-1',
        entity_id: 'ORD-1',
        account_id: 'account-1',
        amount: 8000,
        currency: 'XAF',
      });

      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          accountId: 'account-1',
          amount: 8000,
          transactionType: 'hold',
          referenceId: 'order-123',
          idempotencyKey: 'claim:hold:order-123:agent-123:tx-claim-1',
        })
      );
      accountsService.hasTransactionForReference.mockResolvedValue(false);
    });

    it('processClaimOrderPayment does not hold again when this agent already has the order', async () => {
      jest.spyOn(service as any, 'requireOrderDetailsByNumber').mockResolvedValue({
        id: 'order-123',
        order_number: 'ORD-1',
        assigned_agent_id: 'agent-123',
      });
      hasuraSystemService.getAccountById = jest.fn().mockResolvedValue({
        id: 'account-1',
        user_id: 'agent-123',
      });
      hasuraSystemService.getUserById = jest.fn().mockResolvedValue({
        ...mockAgentUser,
        personas: ['agent'],
      });
      accountsService.hasTransactionForReference.mockResolvedValue(true);
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      const updateHold = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' } as any);
      const assign = jest.spyOn(service as any, 'assignOrderToAgent');
      const history = jest
        .spyOn(service as any, 'createStatusHistoryEntry')
        .mockResolvedValue(undefined);

      await service.processClaimOrderPayment({
        id: 'tx-claim-1',
        entity_id: 'ORD-1',
        account_id: 'account-1',
        amount: 8000,
        currency: 'XAF',
      });

      expect(assign).not.toHaveBeenCalled();
      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
      expect(history).not.toHaveBeenCalled();
      expect(updateHold).toHaveBeenCalledWith('hold-1', {
        agent_hold_amount: 8000,
        agent_id: 'agent-123',
      });
    });

    it('finalizeClientOrderPayment coerces stripped subtotal and fees to 0', async () => {
      const updateOrderHoldSpy = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      jest
        .spyOn(service as any, 'updateOrderStatusAndPaymentStatus')
        .mockResolvedValue(undefined);
      hasuraSystemService.executeMutation.mockResolvedValue({});

      await (service as any).finalizeClientOrderPayment(
        {
          id: 'order-123',
          order_number: 'ORD-1',
          payment_status: 'authorized',
        },
        'account-1'
      );

      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
      expect(updateOrderHoldSpy).toHaveBeenCalledWith('hold-1', {
        client_hold_amount: 0,
        delivery_fees: 0,
      });

      updateOrderHoldSpy.mockRestore();
    });

    it('finalizeClientOrderPayment holds the post-credit total, not raw subtotal', async () => {
      const updateOrderHoldSpy = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      jest
        .spyOn(service as any, 'updateOrderPaymentStatusOnly')
        .mockResolvedValue(undefined);
      hasuraSystemService.executeMutation.mockResolvedValue({});

      await (service as any).finalizeClientOrderPayment(
        {
          id: 'order-123',
          order_number: 'ORD-1',
          payment_status: 'authorized',
          subtotal: 10000,
          total_amount: 9000,
          base_delivery_fee: 1000,
          per_km_delivery_fee: 0,
        },
        'account-1'
      );

      expect(accountsService.registerTransaction).toHaveBeenCalledTimes(1);
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 9000, transactionType: 'hold' })
      );
      expect(updateOrderHoldSpy).toHaveBeenCalledWith('hold-1', {
        client_hold_amount: 8000,
        delivery_fees: 1000,
      });

      updateOrderHoldSpy.mockRestore();
    });

    it('finalizeClientOrderPayment only holds the remaining gap after a partial hold', async () => {
      const updateOrderHoldSpy = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      jest
        .spyOn(service as any, 'updateOrderPaymentStatusOnly')
        .mockResolvedValue(undefined);
      hasuraSystemService.executeQuery.mockResolvedValue({
        account_transactions: [{ amount: 8000 }],
      });
      hasuraSystemService.executeMutation.mockResolvedValue({});

      await (service as any).finalizeClientOrderPayment(
        {
          id: 'order-123',
          order_number: 'ORD-1',
          payment_status: 'authorized',
          subtotal: 10000,
          total_amount: 9000,
          base_delivery_fee: 1000,
          per_km_delivery_fee: 0,
        },
        'account-1'
      );

      expect(accountsService.registerTransaction).toHaveBeenCalledTimes(1);
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 1000, transactionType: 'hold' })
      );

      updateOrderHoldSpy.mockRestore();
    });

    it('finalizeClientOrderPayment does not hold again when the ledger already covers the order', async () => {
      const updateOrderHoldSpy = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      jest
        .spyOn(service as any, 'updateOrderPaymentStatusOnly')
        .mockResolvedValue(undefined);
      hasuraSystemService.executeQuery.mockResolvedValue({
        account_transactions: [{ amount: 8000 }, { amount: 1000 }],
      });
      hasuraSystemService.executeMutation.mockResolvedValue({});

      await (service as any).finalizeClientOrderPayment(
        {
          id: 'order-123',
          order_number: 'ORD-1',
          payment_status: 'authorized',
          subtotal: 10000,
          total_amount: 9000,
          base_delivery_fee: 1000,
          per_km_delivery_fee: 0,
        },
        'account-1'
      );

      expect(accountsService.registerTransaction).not.toHaveBeenCalled();

      updateOrderHoldSpy.mockRestore();
    });

    it('finalizeClientOrderPayment holds nothing when credits cover the order', async () => {
      const updateOrderHoldSpy = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      jest
        .spyOn(service as any, 'updateOrderPaymentStatusOnly')
        .mockResolvedValue(undefined);
      hasuraSystemService.executeMutation.mockResolvedValue({});

      await (service as any).finalizeClientOrderPayment(
        {
          id: 'order-123',
          order_number: 'ORD-1',
          payment_status: 'authorized',
          subtotal: 10000,
          total_amount: 0,
          base_delivery_fee: 1000,
          per_km_delivery_fee: 0,
        },
        'account-1'
      );

      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
      expect(updateOrderHoldSpy).toHaveBeenCalledWith('hold-1', {
        client_hold_amount: 0,
        delivery_fees: 0,
      });

      updateOrderHoldSpy.mockRestore();
    });

    it('finalizeClientOrderPayment skips pickup PIN for store pickup', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      jest.spyOn(service, 'updateOrderHold').mockResolvedValue({ id: 'hold-1' });
      jest
        .spyOn(service as any, 'markOrderPaidAfterPaymentFinalize')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'setOrderDeliveryPinHash')
        .mockResolvedValue(undefined);
      hasuraSystemService.executeMutation.mockResolvedValue({});

      await (service as any).finalizeClientOrderPayment(
        {
          id: 'order-123',
          order_number: 'ORD-1',
          payment_status: 'pending',
          fulfillment_method: 'pickup',
          subtotal: 5000,
          total_amount: 5000,
          base_delivery_fee: 0,
          per_km_delivery_fee: 0,
        },
        'account-1',
        { skipOrderPlacedNotifications: true }
      );

      expect(
        (service as any).deliveryPinService.generatePin
      ).not.toHaveBeenCalled();
      expect(
        (service as any).setOrderDeliveryPinHash
      ).not.toHaveBeenCalled();
    });

    it('assertPayAfterPaidBeforeReady blocks unpaid pay-after orders', () => {
      expect(() =>
        (service as any).assertPayAfterPaidBeforeReady({
          pay_after_merchant_confirm: true,
          payment_status: 'pending',
        })
      ).toThrow(/payment/i);

      expect(() =>
        (service as any).assertPayAfterPaidBeforeReady({
          pay_after_merchant_confirm: true,
          payment_status: 'paid',
        })
      ).not.toThrow();
    });

    it('finalizePayAtDeliveryPaymentAndComplete settles the post-credit total', async () => {
      const padOrder = {
        id: 'order-123',
        order_number: 'ORD-1',
        payment_status: 'pending',
        fulfillment_method: 'delivery',
        delivery_pin_hash: 'legacy-hash',
        subtotal: 10000,
        total_amount: 9000,
        base_delivery_fee: 1000,
        per_km_delivery_fee: 0,
      };
      jest.spyOn(service as any, 'getOrderDetails').mockResolvedValue(padOrder);
      const updateOrderHoldSpy = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      const itemSettle = jest
        .spyOn(service, 'processOrderPayment')
        .mockResolvedValue(undefined);
      const deliverySettle = jest
        .spyOn(service, 'processOrderDeliveryPayment')
        .mockResolvedValue(undefined);
      const completeSpy = jest
        .spyOn(service as any, 'completeOrderWithSideEffects')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'updateOrderPaymentStatusOnly')
        .mockResolvedValue(undefined);

      await (service as any).finalizePayAtDeliveryPaymentAndComplete({
        id: 'order-123',
        order_number: 'ORD-1',
        payment_status: 'pending',
        subtotal: 10000,
        total_amount: 9000,
        base_delivery_fee: 1000,
        per_km_delivery_fee: 0,
      });

      expect(updateOrderHoldSpy).toHaveBeenCalledWith('hold-1', {
        client_hold_amount: 8000,
        delivery_fees: 1000,
      });
      expect(itemSettle).toHaveBeenCalledWith('order-123');
      expect(deliverySettle).toHaveBeenCalledWith('order-123');
      expect(completeSpy).toHaveBeenCalled();

      updateOrderHoldSpy.mockRestore();
      itemSettle.mockRestore();
      deliverySettle.mockRestore();
      completeSpy.mockRestore();
    });

    it('finalizePayAtDeliveryPaymentAndComplete awaits client confirm on new-flow orders', async () => {
      const padOrder = {
        id: 'order-123',
        order_number: 'ORD-1',
        payment_status: 'pending',
        fulfillment_method: 'delivery',
        delivery_pin_hash: null,
        current_status: 'out_for_delivery',
        subtotal: 10000,
        total_amount: 9000,
        base_delivery_fee: 1000,
        per_km_delivery_fee: 0,
      };
      jest.spyOn(service as any, 'getOrderDetails').mockResolvedValue(padOrder);
      jest.spyOn(service, 'updateOrderHold').mockResolvedValue({ id: 'hold-1' });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      const itemSettle = jest
        .spyOn(service, 'processOrderPayment')
        .mockResolvedValue(undefined);
      const deliverySettle = jest
        .spyOn(service, 'processOrderDeliveryPayment')
        .mockResolvedValue(undefined);
      const completeSpy = jest
        .spyOn(service as any, 'completeOrderWithSideEffects')
        .mockResolvedValue(undefined);
      const awaitingSpy = jest
        .spyOn(service as any, 'enterAwaitingAfterPad')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'updateOrderPaymentStatusOnly')
        .mockResolvedValue(undefined);

      await (service as any).finalizePayAtDeliveryPaymentAndComplete(padOrder);

      expect(awaitingSpy).toHaveBeenCalled();
      expect(itemSettle).not.toHaveBeenCalled();
      expect(deliverySettle).not.toHaveBeenCalled();
      expect(completeSpy).not.toHaveBeenCalled();
    });

    it('finalizeClientOrderPayment does not regress assigned_to_agent to pending', async () => {
      const updateOrderHoldSpy = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      const statusAndPaymentSpy = jest
        .spyOn(service as any, 'updateOrderStatusAndPaymentStatus')
        .mockResolvedValue(undefined);
      const paymentOnlySpy = jest
        .spyOn(service as any, 'updateOrderPaymentStatusOnly')
        .mockResolvedValue(undefined);
      hasuraSystemService.executeMutation.mockResolvedValue({});

      await (service as any).finalizeClientOrderPayment(
        {
          id: 'order-123',
          order_number: 'ORD-1',
          current_status: 'assigned_to_agent',
          payment_status: 'authorized',
          subtotal: 40,
          base_delivery_fee: 5,
          per_km_delivery_fee: 0,
        },
        'account-1'
      );

      expect(statusAndPaymentSpy).not.toHaveBeenCalled();
      expect(paymentOnlySpy).toHaveBeenCalledWith('order-123', 'paid', {
        liveOnly: true,
      });

      statusAndPaymentSpy.mockRestore();
      paymentOnlySpy.mockRestore();
      updateOrderHoldSpy.mockRestore();
    });

    it('holds pay-after pickup payment instead of settling a confirmed order', async () => {
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        expect(query).toContain('pay_after_merchant_confirm');
        return {
          orders: [
            {
              id: 'order-123',
              order_number: '33893166',
              current_status: 'confirmed',
              payment_timing: 'pay_at_pickup',
              payment_status: 'pending',
              pay_after_merchant_confirm: true,
              fulfillment_method: 'pickup',
            },
          ],
        };
      });
      const payAfterSpy = jest
        .spyOn(service as any, 'finalizeCookedFoodPayAfterConfirm')
        .mockResolvedValue(undefined);
      const settleSpy = jest
        .spyOn(service, 'processOrderPayment')
        .mockResolvedValue('settled');

      await service.finalizeOrderAfterIncomingPayment({
        entity_id: '33893166',
        account_id: 'account-1',
        reference: '33893166-1791034187402-3q3ck1',
      });

      expect(payAfterSpy).toHaveBeenCalled();
      expect(settleSpy).not.toHaveBeenCalled();

      payAfterSpy.mockRestore();
      settleSpy.mockRestore();
    });

    it('finalizeOrderAfterIncomingPayment loads order without agent API transform', async () => {
      const rawOrder = {
        id: 'order-123',
        order_number: 'ORD-1',
        payment_timing: 'pay_now',
        payment_status: 'pending',
        subtotal: 50,
        base_delivery_fee: 3,
        per_km_delivery_fee: 2,
      };
      const requireSpy = jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue(rawOrder);
      const getByNumberSpy = jest.spyOn(service, 'getOrderByNumber');
      const finalizeSpy = jest
        .spyOn(service as any, 'finalizeClientOrderPayment')
        .mockResolvedValue(undefined);

      await service.finalizeOrderAfterIncomingPayment({
        entity_id: 'ORD-1',
        account_id: 'account-1',
      });

      expect(requireSpy).toHaveBeenCalledWith('ORD-1');
      expect(getByNumberSpy).not.toHaveBeenCalled();
      expect(finalizeSpy).toHaveBeenCalledWith(rawOrder, 'account-1');

      requireSpy.mockRestore();
      getByNumberSpy.mockRestore();
      finalizeSpy.mockRestore();
    });

    it('loads pay_after_merchant_confirm when resolving an order by number', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders: [{ id: 'order-123', order_number: 'ORD-1' }],
      });

      await service.getOrderForProcessingByNumber('ORD-1');

      expect(hasuraSystemService.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('pay_after_merchant_confirm'),
        { orderNumber: 'ORD-1' }
      );
    });

    it('holds a confirmed pay-after order instead of settling PAD/PAP', async () => {
      const rawOrder = {
        id: 'order-123',
        order_number: 'ORD-1',
        current_status: 'confirmed',
        payment_timing: 'pay_at_pickup',
        payment_status: 'pending',
        pay_after_merchant_confirm: true,
        client: { user_id: 'client-456' },
        currency: 'XAF',
      };
      const requireSpy = jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue(rawOrder);
      const holdSpy = jest
        .spyOn(service as any, 'finalizeCookedFoodPayAfterConfirm')
        .mockResolvedValue(undefined);
      const settleSpy = jest
        .spyOn(service as any, 'settleAndCompletePadPayment')
        .mockResolvedValue(undefined);

      await service.finalizeOrderAfterIncomingPayment({
        entity_id: 'ORD-1',
        account_id: 'account-1',
      });

      expect(holdSpy).toHaveBeenCalledWith(rawOrder);
      expect(settleSpy).not.toHaveBeenCalled();

      requireSpy.mockRestore();
      holdSpy.mockRestore();
      settleSpy.mockRestore();
    });

    it('PAD finalize reroutes to hold when the order is pay-after-confirm', async () => {
      const confirmedPayAfter = {
        id: 'order-123',
        order_number: 'ORD-1',
        current_status: 'confirmed',
        payment_timing: 'pay_at_pickup',
        payment_status: 'pending',
        pay_after_merchant_confirm: true,
      };
      jest
        .spyOn(service as any, 'getOrderDetails')
        .mockResolvedValue(confirmedPayAfter);
      const holdSpy = jest
        .spyOn(service as any, 'finalizeCookedFoodPayAfterConfirm')
        .mockResolvedValue(undefined);
      const settleSpy = jest
        .spyOn(service as any, 'settleAndCompletePadPayment')
        .mockResolvedValue(undefined);
      const itemSettle = jest
        .spyOn(service, 'processOrderPayment')
        .mockResolvedValue('settled' as any);

      await (service as any).finalizePayAtDeliveryPaymentAndComplete({
        id: 'order-123',
        order_number: 'ORD-1',
        payment_timing: 'pay_at_pickup',
        payment_status: 'pending',
      });

      expect(holdSpy).toHaveBeenCalledWith(confirmedPayAfter);
      expect(settleSpy).not.toHaveBeenCalled();
      expect(itemSettle).not.toHaveBeenCalled();

      holdSpy.mockRestore();
      settleSpy.mockRestore();
      itemSettle.mockRestore();
    });

    it('finalizeOrderAfterAuthorization does not resurrect a cancelled order', async () => {
      const requireSpy = jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          id: 'order-123',
          order_number: 'ORD-1',
          current_status: 'cancelled',
          payment_status: 'cancelled',
          payment_timing: 'pay_now',
          payment_source: 'credit_card',
        });

      await service.finalizeOrderAfterAuthorization({
        entity_id: 'ORD-1',
        transaction_id: 'pi_late',
      });

      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
      expect(stripeCaptureService.cancelOrderPaymentIntent).not.toHaveBeenCalled();

      requireSpy.mockRestore();
    });

    it('finalizeOrderAfterAuthorization releases Stripe when CAS finds the order already cancelled', async () => {
      const requireSpy = jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          id: 'order-123',
          order_number: 'ORD-1',
          current_status: 'pending_payment',
          payment_status: 'pending',
          payment_timing: 'pay_now',
        });
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_orders: { affected_rows: 0 },
      });

      await service.finalizeOrderAfterAuthorization({
        entity_id: 'ORD-1',
        transaction_id: 'pi_late',
      });

      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('mutation AuthorizeOrderPayment'),
        expect.objectContaining({
          orderId: 'order-123',
          allowedStatuses: ['pending_payment', 'pending'],
        })
      );
      expect(stripeCaptureService.cancelOrderPaymentIntent).toHaveBeenCalledWith({
        orderNumber: 'ORD-1',
        orderId: 'order-123',
      });

      requireSpy.mockRestore();
    });

    it('finalizeOrderAfterIncomingPayment does not mark a cancelled order paid', async () => {
      const requireSpy = jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          id: 'order-123',
          order_number: 'ORD-1',
          current_status: 'cancelled',
          payment_status: 'pending',
          payment_timing: 'pay_now',
          payment_source: 'credit_card',
        });
      const finalizeSpy = jest
        .spyOn(service as any, 'finalizeClientOrderPayment')
        .mockResolvedValue(undefined);

      await service.finalizeOrderAfterIncomingPayment({
        entity_id: 'ORD-1',
        account_id: 'account-1',
      });

      expect(finalizeSpy).not.toHaveBeenCalled();
      expect(stripeCaptureService.cancelOrderPaymentIntent).toHaveBeenCalledWith({
        orderNumber: 'ORD-1',
        orderId: 'order-123',
      });

      requireSpy.mockRestore();
      finalizeSpy.mockRestore();
    });
  });

  describe('getOpenOrders', () => {
    const previewAgentUser = {
      ...mockAgentUser,
      agent: { id: 'agent-123', user_id: 'agent-123', is_verified: false },
    };

    const openOrderRow = {
      order_number: 'ORD-1',
      business_location: {
        address: { country: 'CM', state: 'Littoral' },
      },
      subtotal: 1000,
      base_delivery_fee: 100,
      per_km_delivery_fee: 10,
      currency: 'XAF',
      current_status: 'ready_for_pickup',
      order_items: [],
    };

    beforeEach(() => {
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'agent',
        jwtAllowedRoles: ['agent'],
      });
      hasuraSystemService.getAllUserAddresses = jest
        .fn()
        .mockResolvedValue([
          { country: 'CM', state: '', is_primary: true },
        ]);
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetAgentStatus')) {
          return { agents_by_pk: { status: 'active' } };
        }
        if (query.includes('OpenOrders')) {
          return { orders: [openOrderRow] };
        }
        return {};
      });
    });

    it('returns country preview with canClaim false for unverified agents', async () => {
      hasuraUserService.getUser.mockResolvedValue(previewAgentUser);

      const result = await service.getOpenOrders();

      expect(result.canClaim).toBe(false);
      expect(result.previewMode).toBe('country');
      expect(result.orders).toHaveLength(1);
      expect(result.orders[0].my_dedicated_store).toBe(false);
    });

    it.each([false, true])('shows pay-on-delivery opportunities only to internal agents (internal: %s)', async (isInternal) => {
      hasuraUserService.getUser.mockResolvedValue({
        ...previewAgentUser,
        agent: { ...previewAgentUser.agent, is_internal: isInternal },
      });
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetAgentStatus')) {
          return { agents_by_pk: { status: 'active' } };
        }
        if (query.includes('OpenOrders')) {
          return {
            orders: [
              { ...openOrderRow, id: 'prepaid', order_number: 'PREPAID', payment_method: 'online' },
              { ...openOrderRow, id: 'unified', order_number: 'UNIFIED', payment_method: 'cash_at_delivery', verified_agent_delivery: true },
              { ...openOrderRow, id: 'unified-no-flag', order_number: 'UNIFIED-2', payment_method: 'cash_at_delivery', verified_agent_delivery: false },
              { ...openOrderRow, id: 'legacy', order_number: 'LEGACY', payment_method: 'pay_on_delivery' },
            ],
          };
        }
        return {};
      });

      const result = await service.getOpenOrders();
      const numbers = result.orders.map((order: any) => order.order_number).sort();
      expect(numbers).toEqual(
        isInternal
          ? ['LEGACY', 'PREPAID', 'UNIFIED', 'UNIFIED-2']
          : ['LEGACY', 'PREPAID']
      );
    });

    it('asks Hasura for confirmed delivery windows first on the open-order list', async () => {
      hasuraUserService.getUser.mockResolvedValue(previewAgentUser);

      await service.getOpenOrders();

      const openOrdersQuery = hasuraSystemService.executeQuery.mock.calls
        .map(([query]) => String(query))
        .find((query) => query.includes('query OpenOrders'));
      expect(openOrdersQuery).toContain(
        'delivery_time_windows(order_by: { is_confirmed: desc, created_at: desc }, limit: 5)'
      );
    });

    it('marks open orders from the agent dedicated stores', async () => {
      hasuraUserService.getUser.mockResolvedValue(previewAgentUser);
      const dedicatedOrder = {
        ...openOrderRow,
        business_location: {
          id: 'loc-1',
          address: { country: 'CM', state: 'Littoral' },
        },
      };
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetAgentStatus')) {
          return { agents_by_pk: { status: 'active' } };
        }
        if (query.includes('OpenOrders')) {
          return { orders: [dedicatedOrder, openOrderRow] };
        }
        if (query.includes('AgentDedicatedStores')) {
          return {
            dedicated_agent_assignments: [{ business_location_id: 'loc-1' }],
          };
        }
        return {};
      });

      const result = await service.getOpenOrders();

      expect(result.orders[0].my_dedicated_store).toBe(true);
      expect(result.orders[1].my_dedicated_store).toBe(false);
    });

    it('returns country listing with canClaim true for verified agents without state', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...mockAgentUser,
        agent: { id: 'agent-123', user_id: 'agent-123', is_verified: true },
      });
      hasuraSystemService.getAllUserAddresses = jest.fn().mockResolvedValue([
        { country: 'CM', state: '', is_primary: true },
      ]);
      (service as any).locationsService = {
        getLatestAgentLocation: jest.fn().mockResolvedValue({
          agentId: 'agent-123',
          latitude: 3.8,
          longitude: 11.5,
          updatedAt: new Date().toISOString(),
        }),
      };
      (service as any).googleDistanceService = {
        reverseGeocode: jest.fn().mockResolvedValue({
          country: 'CM',
          state: '',
        }),
      };

      const result = await service.getOpenOrders();

      expect(result.canClaim).toBe(true);
      expect(result.previewMode).toBe('country');
      expect(result.orders).toHaveLength(1);
    });

    it('returns empty orders for suspended agents', async () => {
      hasuraUserService.getUser.mockResolvedValue(previewAgentUser);
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetAgentStatus')) {
          return { agents_by_pk: { status: 'suspended' } };
        }
        return { orders: [openOrderRow] };
      });

      const result = await service.getOpenOrders();

      expect(result.orders).toHaveLength(0);
      expect(result.canClaim).toBe(false);
    });

    it('includes dropoff timing fields and delivery_time_windows in GET /orders/open', async () => {
      hasuraUserService.getUser.mockResolvedValue(previewAgentUser);
      const timedOrder = {
        ...openOrderRow,
        fulfillment_timing: 'scheduled',
        preferred_delivery_time: '2026-12-26T16:00:00Z',
        estimated_delivery_time: '2026-12-26T17:00:00Z',
        promised_fulfill_by: '2026-12-26T18:00:00Z',
        delivery_time_window_id: 'win-1',
        delivery_time_windows: [
          {
            id: 'win-1',
            slot_id: 'slot-1',
            preferred_date: '2026-12-26',
            time_slot_start: '16:00:00',
            time_slot_end: '20:00:00',
            is_confirmed: true,
            slot: {
              id: 'slot-1',
              slot_name: 'Evening',
              slot_type: 'standard',
              start_time: '16:00:00',
              end_time: '20:00:00',
            },
          },
        ],
      };
      let capturedOpenQuery = '';
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetAgentStatus')) {
          return { agents_by_pk: { status: 'active' } };
        }
        if (query.includes('OpenOrders')) {
          capturedOpenQuery = query;
          return { orders: [timedOrder] };
        }
        return {};
      });

      const result = await service.getOpenOrders();

      expect(capturedOpenQuery).toContain('fulfillment_timing');
      expect(capturedOpenQuery).toContain('delivery_time_windows');
      expect(capturedOpenQuery).toContain('slot_id');
      expect(result.orders[0].fulfillment_timing).toBe('scheduled');
      expect(result.orders[0].delivery_time_window_id).toBe('win-1');
      expect(result.orders[0].delivery_time_windows?.[0]?.slot?.slot_name).toBe('Evening');
    });
  });

  describe('claimOrder verification', () => {
    it('rejects unverified agents with AGENT_NOT_VERIFIED', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...mockAgentUser,
        agent: { id: 'agent-123', user_id: 'agent-123', is_verified: false },
      });
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'agent',
        jwtAllowedRoles: ['agent'],
      });

      await expect(
        service.claimOrder({ orderId: 'order-123' })
      ).rejects.toMatchObject({
        response: {
          error: 'AGENT_NOT_VERIFIED',
        },
        status: HttpStatus.FORBIDDEN,
      });
    });

    it('reverts assignment when the wallet hold fails', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...mockAgentUser,
        agent: { id: 'agent-123', user_id: 'agent-123', is_verified: true },
      });
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'agent',
        jwtAllowedRoles: ['agent'],
      });
      jest.spyOn(service as any, 'getOrderWithItems').mockResolvedValue({
        ...mockReadyOrder,
        fulfillment_method: 'delivery',
        currency: 'XAF',
        verified_agent_delivery: false,
      });
      jest.spyOn(service as any, 'assertClaimableFulfillment').mockReturnValue(undefined);
      jest.spyOn(service as any, 'getAgentStatus').mockResolvedValue('active');
      jest.spyOn(service as any, 'resolveOrderHoldAmount').mockResolvedValue({
        rail: 'mobile_money',
        holdPercentage: 80,
        holdAmount: 8000,
      });
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-1',
        available_balance: 8000,
      });
      const assign = jest
        .spyOn(service as any, 'assignOrderToAgent')
        .mockResolvedValue({ id: 'order-123' });
      const revert = jest
        .spyOn(service as any, 'revertOrderAssignment')
        .mockResolvedValue(undefined);
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
      } as any);
      jest.spyOn(service, 'updateOrderHold').mockResolvedValue({ id: 'hold-1' } as any);
      accountsService.registerTransaction.mockResolvedValue({
        success: false,
        error: 'Insufficient funds for this transaction',
      });

      await expect(
        service.claimOrder({ orderId: 'order-123' })
      ).rejects.toThrow(/Insufficient funds/i);

      expect(assign).toHaveBeenCalled();
      expect(revert).toHaveBeenCalledWith('order-123');
    });
  });

  describe('claimOrder money path (#594 claim core)', () => {
    const verifiedAgentUser = {
      ...mockAgentUser,
      agent: { id: 'agent-123', user_id: 'agent-123', is_verified: true, is_internal: false },
    };
    let assign: jest.SpyInstance;
    let revert: jest.SpyInstance;
    let updateHold: jest.SpyInstance;
    let assigned: jest.SpyInstance;

    const arrange = (opts: { holdAmount: number; balance: number; pendingClaim?: boolean }) => {
      // Private collaborators are swapped the same way as the rest of this file.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const loose = service as any;
      hasuraUserService.getUser.mockResolvedValue(verifiedAgentUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'agent',
        jwtAllowedRoles: ['agent'],
      });
      jest.spyOn(loose, 'getOrderWithItems').mockResolvedValue({
        ...mockReadyOrder,
        id: 'order-123',
        order_number: 'ORD-123',
        subtotal: 10000,
        fulfillment_method: 'delivery',
        currency: 'XAF',
        verified_agent_delivery: false,
      });
      jest.spyOn(loose, 'assertClaimableFulfillment').mockReturnValue(undefined);
      jest.spyOn(loose, 'getAgentStatus').mockResolvedValue('active');
      jest.spyOn(loose, 'resolveOrderHoldAmount').mockResolvedValue({
        rail: opts.holdAmount > 0 ? 'mobile_money' : 'stripe',
        holdPercentage: opts.holdAmount > 0 ? 80 : 0,
        holdAmount: opts.holdAmount,
      });
      jest.spyOn(loose, 'claimHoldCycle').mockResolvedValue(0);
      jest.spyOn(loose, 'createStatusHistoryEntry').mockResolvedValue(undefined);
      assigned = jest.spyOn(loose, 'onOrderAssignedToAgent').mockResolvedValue(undefined);
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-1',
        available_balance: opts.balance,
      });
      loose.mobilePaymentsDatabaseService.hasPendingClaimOrderForOrderNumber = jest
        .fn()
        .mockResolvedValue(opts.pendingClaim === true);
      assign = jest
        .spyOn(loose, 'assignOrderToAgent')
        .mockResolvedValue({ id: 'order-123', assigned_agent_id: 'agent-123' });
      revert = jest.spyOn(loose, 'revertOrderAssignment').mockResolvedValue(undefined);
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({ id: 'hold-1' } as never);
      updateHold = jest.spyOn(service, 'updateOrderHold').mockResolvedValue({ id: 'hold-1' } as never);
      accountsService.registerTransaction.mockReset();
      accountsService.registerTransaction.mockResolvedValue({ success: true });
    };

    it('holds the computed amount on the agent account and records it on the order hold', async () => {
      arrange({ holdAmount: 8000, balance: 9000 });
      const result = await service.claimOrder({ orderId: 'order-123' });
      expect(result).toMatchObject({ success: true, holdAmount: 8000 });
      // A normal claim carries no dedicated stamp.
      expect(assign).toHaveBeenCalledWith('order-123', 'agent-123', 'assigned_to_agent', undefined);
      expect(updateHold).toHaveBeenCalledWith('hold-1', { agent_hold_amount: 8000, agent_id: 'agent-123' });
      expect(accountsService.registerTransaction).toHaveBeenCalledTimes(1);
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          accountId: 'account-1',
          amount: 8000,
          transactionType: 'hold',
          referenceId: 'order-123',
          idempotencyKey: 'claim:hold:order-123:agent-123:0',
        })
      );
      expect(assigned).toHaveBeenCalledWith('order-123', 'agent-123');
      expect(revert).not.toHaveBeenCalled();
    });

    it('hold 0 (internal agent or Stripe): no balance check, no hold transaction, agent_hold_amount 0', async () => {
      arrange({ holdAmount: 0, balance: -500 });
      const result = await service.claimOrder({ orderId: 'order-123' });
      expect(result).toMatchObject({ success: true, holdAmount: 0 });
      expect(updateHold).toHaveBeenCalledWith('hold-1', { agent_hold_amount: 0, agent_id: 'agent-123' });
      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
    });

    it('reverts the assignment when the hold transaction fails', async () => {
      arrange({ holdAmount: 8000, balance: 9000 });
      accountsService.registerTransaction.mockResolvedValue({ success: false, error: 'Insufficient funds' });
      await expect(service.claimOrder({ orderId: 'order-123' })).rejects.toMatchObject({
        status: HttpStatus.PAYMENT_REQUIRED,
      });
      expect(assign).toHaveBeenCalled();
      expect(revert).toHaveBeenCalledWith('order-123');
      expect(assigned).not.toHaveBeenCalled();
    });

    it('refuses a negative balance before assigning', async () => {
      arrange({ holdAmount: 8000, balance: -1 });
      await expect(service.claimOrder({ orderId: 'order-123' })).rejects.toThrow(/balance is negative/i);
      expect(assign).not.toHaveBeenCalled();
      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
    });

    it('refuses a balance below the hold before assigning', async () => {
      arrange({ holdAmount: 8000, balance: 7999 });
      await expect(service.claimOrder({ orderId: 'order-123' })).rejects.toThrow(/Insufficient balance/);
      expect(assign).not.toHaveBeenCalled();
    });

    it('refuses with PENDING_CLAIM when another agent is completing a claim top-up', async () => {
      arrange({ holdAmount: 8000, balance: 9000, pendingClaim: true });
      await expect(service.claimOrder({ orderId: 'order-123' })).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        response: { error: 'PENDING_CLAIM' },
      });
      expect(assign).not.toHaveBeenCalled();
    });
  });

  describe('#594 PR 5 dedicated claims, offer accept/decline and the confirm reminder', () => {
    // Private collaborators are swapped the same way as the rest of this file.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const loose = () => service as any;
    const agentUser = {
      ...mockAgentUser,
      agent: { id: 'agent-123', user_id: 'agent-123', is_verified: true, is_internal: false },
    };
    const arrangeClaim = (opts: { holdAmount: number; balance: number }) => {
      hasuraUserService.getUser.mockResolvedValue(agentUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({ jwtDefaultRole: 'agent', jwtAllowedRoles: ['agent'] });
      jest.spyOn(loose(), 'getOrderWithItems').mockResolvedValue({
        ...mockReadyOrder,
        id: 'order-123',
        order_number: 'ORD-123',
        fulfillment_method: 'delivery',
        currency: 'XAF',
        verified_agent_delivery: false,
      });
      jest.spyOn(loose(), 'assertClaimableFulfillment').mockReturnValue(undefined);
      jest.spyOn(loose(), 'getAgentStatus').mockResolvedValue('active');
      jest.spyOn(loose(), 'resolveOrderHoldAmount').mockResolvedValue({
        rail: 'mobile_money',
        holdPercentage: opts.holdAmount > 0 ? 80 : 0,
        holdAmount: opts.holdAmount,
      });
      jest.spyOn(loose(), 'claimHoldCycle').mockResolvedValue(0);
      jest.spyOn(loose(), 'onOrderAssignedToAgent').mockResolvedValue(undefined);
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({ id: 'hold-1' } as never);
      jest.spyOn(service, 'updateOrderHold').mockResolvedValue({ id: 'hold-1' } as never);
      hasuraSystemService.getAccount.mockResolvedValue({ id: 'account-1', available_balance: opts.balance });
      loose().mobilePaymentsDatabaseService.hasPendingClaimOrderForOrderNumber = jest.fn().mockResolvedValue(false);
      accountsService.registerTransaction.mockReset();
      accountsService.registerTransaction.mockResolvedValue({ success: true });
    };
    const assignMutations = () =>
      hasuraSystemService.executeMutation.mock.calls.filter(([q]) => String(q).includes('mutation AssignOrderToAgent'));
    const assigned = { update_orders: { affected_rows: 1, returning: [{ id: 'order-123', assigned_agent_id: 'agent-123' }] } };

    it('a system auto-assignment stamps the source, assignment and release window in the atomic update', async () => {
      arrangeClaim({ holdAmount: 0, balance: 0 });
      const history = jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
      hasuraSystemService.executeMutation.mockReset();
      hasuraSystemService.executeMutation.mockResolvedValue(assigned);
      await service.claimOrderForAgent({
        orderId: 'order-123',
        user: { id: 'agent-user', first_name: 'Awa', last_name: 'N' },
        agent: { id: 'agent-123', is_verified: true, is_internal: true },
        fundsCheckSource: 'claim',
        assignment: { source: 'dedicated_auto', dedicatedAssignmentId: 'as-1', releaseUntil: '2026-10-18T09:02:00.000Z' },
      });
      const [query, vars] = assignMutations()[0];
      expect(query).toContain('assignment_source: $assignmentSource');
      expect(query).toContain('dedicated_assignment_id: $dedicatedAssignmentId');
      expect(query).toContain('dedicated_release_until: $dedicatedReleaseUntil');
      expect(query).toContain('{ assigned_agent_id: { _is_null: true } }');
      expect(vars).toEqual({
        orderId: 'order-123',
        agentId: 'agent-123',
        status: 'assigned_to_agent',
        assignmentSource: 'dedicated_auto',
        dedicatedAssignmentId: 'as-1',
        dedicatedReleaseUntil: '2026-10-18T09:02:00.000Z',
      });
      expect(history).toHaveBeenCalledWith(
        'order-123',
        'assigned_to_agent',
        'Order auto-assigned to dedicated agent Awa N',
        'system',
        null
      );
    });

    const dedicatedClaims = () =>
      hasuraSystemService.executeMutation.mock.calls.filter(([q]) => String(q).includes('mutation DedicatedClaimOrder'));
    const claimed = { dedicated_claim_order: [{ id: 'order-123', assigned_agent_id: 'agent-123' }] };
    const stampAuto = { source: 'dedicated_auto' as const, dedicatedAssignmentId: 'as-1', releaseUntil: '2026-10-18T09:02:00.000Z', maxActiveOrders: 10, countOffers: true };

    it('QA #607 N1: a capped dedicated claim runs dedicated_claim_order (lock + count + assign in one call)', async () => {
      arrangeClaim({ holdAmount: 0, balance: 0 });
      jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
      hasuraSystemService.executeMutation.mockReset();
      hasuraSystemService.executeMutation.mockImplementation(async (q: string) => (String(q).includes('DedicatedClaimOrder') ? claimed : assigned));
      await service.claimOrderForAgent({
        orderId: 'order-123',
        user: { id: 'agent-user', first_name: 'Awa', last_name: 'N' },
        agent: { id: 'agent-123', is_verified: true, is_internal: true },
        fundsCheckSource: 'claim',
        assignment: stampAuto,
      });
      expect(assignMutations()).toHaveLength(0);
      const [query, vars] = dedicatedClaims()[0];
      expect(query).toContain('dedicated_claim_order(args:');
      expect(vars).toEqual({
        orderId: 'order-123',
        agentId: 'agent-123',
        status: 'assigned_to_agent',
        source: 'dedicated_auto',
        assignmentId: 'as-1',
        releaseUntil: '2026-10-18T09:02:00.000Z',
        max: 10,
        countOffers: true,
      });
    });

    it('QA #607 N1: over the cap -> 409 DEDICATED_AT_CAPACITY; no row -> ALREADY_ASSIGNED', async () => {
      const assign = (a: unknown) => loose().assignOrderToAgent('order-123', 'agent-123', 'assigned_to_agent', a);
      hasuraSystemService.executeMutation.mockReset();
      hasuraSystemService.executeMutation.mockRejectedValueOnce(
        Object.assign(new Error('database query error'), {
          response: { errors: [{ message: 'dedicated_order_cap_exceeded: agent agent-123 has 10 of 10 active dedicated orders' }] },
        })
      );
      const cap = await assign(stampAuto).catch((e: unknown) => e);
      expect(cap).toBeInstanceOf(HttpException);
      expect(cap.getStatus()).toBe(409);
      expect(cap.getResponse()).toMatchObject({ error: 'DEDICATED_AT_CAPACITY' });
      hasuraSystemService.executeMutation.mockResolvedValueOnce({ dedicated_claim_order: [] });
      const lost = await assign(stampAuto).catch((e: unknown) => e);
      expect(lost.getResponse()).toMatchObject({ error: 'ALREADY_ASSIGNED' });
      const other = new Error('boom');
      hasuraSystemService.executeMutation.mockRejectedValueOnce(other);
      await expect(assign(stampAuto)).rejects.toBe(other);
    });

    describe('QA #607 N2: claim with top-up on a dedicated offer', () => {
      const stampOffer = { source: 'dedicated_offer' as const, dedicatedAssignmentId: 'as-9', maxActiveOrders: 10, countOffers: false };
      const offers = (kind: string | null, accept: () => Promise<unknown>) => {
        loose().orderOffersService = {
          getActiveOfferForAgent: jest.fn().mockResolvedValue(kind ? { id: 'of-1', expires_at: 'x', offer_kind: kind } : null),
          dedicatedAcceptAssignment: jest.fn(accept),
        };
        return loose().orderOffersService;
      };

      it('re-checks and stamps the claim (hold 0)', async () => {
        arrangeClaim({ holdAmount: 0, balance: 0 });
        jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
        const svc = offers('dedicated', async () => stampOffer);
        hasuraSystemService.executeMutation.mockReset();
        hasuraSystemService.executeMutation.mockImplementation(async (q: string) => (String(q).includes('DedicatedClaimOrder') ? claimed : assigned));
        await service.claimOrderWithTopup({ orderId: 'order-123' });
        expect(svc.dedicatedAcceptAssignment).toHaveBeenCalledWith('order-123', 'agent-123');
        expect(dedicatedClaims()[0][1]).toMatchObject({ source: 'dedicated_offer', assignmentId: 'as-9', countOffers: false });
        expect(assignMutations()).toHaveLength(0);
      });

      it('a refused re-check stops the claim before any charge or assignment', async () => {
        arrangeClaim({ holdAmount: 5000, balance: 0 });
        const refusal = new HttpException({ code: 'off_today' }, HttpStatus.CONFLICT);
        offers('dedicated', async () => Promise.reject(refusal));
        hasuraSystemService.executeMutation.mockReset();
        hasuraSystemService.executeMutation.mockResolvedValue(assigned);
        await expect(service.claimOrderWithTopup({ orderId: 'order-123' })).rejects.toBe(refusal);
        expect(assignMutations()).toHaveLength(0);
        expect(dedicatedClaims()).toHaveLength(0);
        expect(loose().mobilePaymentsDatabaseService.hasPendingClaimOrderForOrderNumber).not.toHaveBeenCalled();
      });

      it('a standard offer (or none) keeps today\'s unstamped claim', async () => {
        for (const kind of ['standard', null]) {
          arrangeClaim({ holdAmount: 0, balance: 0 });
          jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
          const svc = offers(kind, async () => stampOffer);
          hasuraSystemService.executeMutation.mockReset();
          hasuraSystemService.executeMutation.mockResolvedValue(assigned);
          await service.claimOrderWithTopup({ orderId: 'order-123' });
          expect(svc.dedicatedAcceptAssignment).not.toHaveBeenCalled();
          expect(assignMutations()[0][0]).not.toContain('assignment_source');
        }
      });

      it('payment completion stamps a still-live dedicated offer; a refusal then assigns unstamped', async () => {
        const order = { id: 'order-123', order_number: 'ORD-123', assigned_agent_id: null };
        offers('dedicated', async () => stampOffer);
        hasuraSystemService.executeMutation.mockReset();
        hasuraSystemService.executeMutation.mockImplementation(async (q: string) => (String(q).includes('DedicatedClaimOrder') ? claimed : assigned));
        await expect(loose().assignClaimIfOpen(order, 'agent-123')).resolves.toBe('assigned');
        expect(dedicatedClaims()).toHaveLength(1);
        expect(assignMutations()).toHaveLength(0);

        offers('dedicated', async () => Promise.reject(new HttpException({ code: 'paused' }, HttpStatus.CONFLICT)));
        hasuraSystemService.executeMutation.mockClear();
        await expect(loose().assignClaimIfOpen(order, 'agent-123')).resolves.toBe('assigned');
        expect(dedicatedClaims()).toHaveLength(0);
        expect(assignMutations()[0][0]).not.toContain('assignment_source');
      });

      it('QA #607 R1: a cap refusal at completion is final, never an uncapped plain claim', async () => {
        const order = { id: 'order-123', order_number: 'ORD-123', assigned_agent_id: null };
        // 1. dedicated_claim_order over the cap (409 DEDICATED_AT_CAPACITY).
        offers('dedicated', async () => stampOffer);
        hasuraSystemService.executeMutation.mockReset();
        hasuraSystemService.executeMutation.mockImplementation(async (q: string) => {
          if (String(q).includes('DedicatedClaimOrder')) {
            throw Object.assign(new Error('database query error'), {
              response: { errors: [{ message: 'dedicated_order_cap_exceeded: agent agent-123 has 10 of 10 active dedicated orders' }] },
            });
          }
          return assigned;
        });
        await expect(loose().assignClaimIfOpen(order, 'agent-123')).resolves.toBe('at_capacity');
        expect(dedicatedClaims()).toHaveLength(1);
        expect(assignMutations()).toHaveLength(0);

        // 2. the accept re-check itself refuses at the cap.
        offers('dedicated', async () =>
          Promise.reject(new HttpException({ error: 'DEDICATED_OFFER_INELIGIBLE', code: 'at_capacity', reason: 'at_capacity' }, HttpStatus.CONFLICT))
        );
        hasuraSystemService.executeMutation.mockReset();
        hasuraSystemService.executeMutation.mockResolvedValue(assigned);
        await expect(loose().assignClaimIfOpen(order, 'agent-123')).resolves.toBe('at_capacity');
        expect(dedicatedClaims()).toHaveLength(0);
        expect(assignMutations()).toHaveLength(0);
      });
    });

    it('a normal claim keeps today\'s mutation (no dedicated columns) and agent history', async () => {
      arrangeClaim({ holdAmount: 0, balance: 0 });
      const history = jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
      hasuraSystemService.executeMutation.mockReset();
      hasuraSystemService.executeMutation.mockResolvedValue(assigned);
      await service.claimOrder({ orderId: 'order-123' });
      const [query, vars] = assignMutations()[0];
      expect(query).not.toContain('assignment_source');
      expect(vars).toEqual({ orderId: 'order-123', agentId: 'agent-123', status: 'assigned_to_agent' });
      expect(history).toHaveBeenCalledWith('order-123', 'assigned_to_agent', expect.any(String), 'agent', 'agent-123');
    });

    it('a dedicated assignment write retries a 40P01 deadlock abort; a normal claim does not', async () => {
      arrangeClaim({ holdAmount: 0, balance: 0 });
      jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
      const deadlock = Object.assign(new Error('deadlock detected'), { code: '40P01' });
      hasuraSystemService.executeMutation.mockReset();
      hasuraSystemService.executeMutation.mockRejectedValueOnce(deadlock).mockResolvedValue(assigned);
      await service.claimOrderForAgent({
        orderId: 'order-123',
        user: { id: 'agent-user' },
        agent: { id: 'agent-123', is_verified: true, is_internal: true },
        fundsCheckSource: 'claim',
        assignment: { source: 'dedicated_auto', dedicatedAssignmentId: 'as-1' },
      });
      expect(assignMutations()).toHaveLength(2);

      hasuraSystemService.executeMutation.mockReset();
      hasuraSystemService.executeMutation.mockRejectedValueOnce(deadlock).mockResolvedValue(assigned);
      await expect(service.claimOrder({ orderId: 'order-123' })).rejects.toThrow(/deadlock/);
      expect(assignMutations()).toHaveLength(1);
    });

    it('accepting a dedicated offer stamps dedicated_offer; a dropped balance fails with the hold error before assigning', async () => {
      arrangeClaim({ holdAmount: 8000, balance: 7000 });
      jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
      const offers = {
        getActiveOfferForAgent: jest.fn().mockResolvedValue({ id: 'offer-1', expires_at: 'x', offer_kind: 'dedicated' }),
        dedicatedAcceptAssignment: jest.fn().mockResolvedValue({ source: 'dedicated_offer', dedicatedAssignmentId: 'as-9' }),
        markOfferLost: jest.fn(),
      };
      loose().orderOffersService = offers;
      const assign = jest.spyOn(loose(), 'assignOrderToAgent').mockResolvedValue({ id: 'order-123' });
      await expect(service.acceptOrderOffer({ orderId: 'order-123' })).rejects.toThrow(/Insufficient balance/);
      expect(offers.dedicatedAcceptAssignment).toHaveBeenCalledWith('order-123', 'agent-123');
      expect(assign).not.toHaveBeenCalled();

      hasuraSystemService.getAccount.mockResolvedValue({ id: 'account-1', available_balance: 9000 });
      await service.acceptOrderOffer({ orderId: 'order-123' });
      expect(assign).toHaveBeenCalledWith('order-123', 'agent-123', 'assigned_to_agent', {
        source: 'dedicated_offer',
        dedicatedAssignmentId: 'as-9',
      });
    });

    it('coverage Take ensures an early offer when none is active, then accepts', async () => {
      arrangeClaim({ holdAmount: 0, balance: 0 });
      jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
      const offers = {
        getActiveOfferForAgent: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValue({ id: 'offer-1', expires_at: 'x', offer_kind: 'dedicated' }),
        dedicatedAcceptAssignment: jest.fn().mockResolvedValue({ source: 'dedicated_offer', dedicatedAssignmentId: 'as-9' }),
        markOfferLost: jest.fn(),
      };
      loose().orderOffersService = offers;
      loose().designatedFirst = {
        ensureEarlyOfferForAgent: jest.fn().mockResolvedValue(true),
        reopenLateOffer: jest.fn().mockResolvedValue(false),
      };
      const assign = jest.spyOn(loose(), 'assignOrderToAgent').mockResolvedValue({ id: 'order-123' });
      await service.acceptOrderOffer({ orderId: 'order-123' });
      expect(loose().designatedFirst.ensureEarlyOfferForAgent).toHaveBeenCalledWith('order-123', 'agent-123');
      expect(offers.dedicatedAcceptAssignment).toHaveBeenCalledWith('order-123', 'agent-123');
      expect(assign).toHaveBeenCalledWith('order-123', 'agent-123', 'assigned_to_agent', {
        source: 'dedicated_offer',
        dedicatedAssignmentId: 'as-9',
      });
    });

    it('Drop of a designated assignment excludes the agent so Coverage Take cannot reclaim', async () => {
      hasuraUserService.getUser.mockResolvedValue(agentUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({ jwtDefaultRole: 'agent', jwtAllowedRoles: ['agent'] });
      jest.spyOn(loose(), 'getOrderDetails').mockResolvedValue({
        id: 'order-123',
        current_status: 'assigned_to_agent',
        assigned_agent_id: 'agent-123',
        currency: 'XAF',
      });
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_orders: {
          affected_rows: 1,
          returning: [{ id: 'order-123', current_status: 'ready_for_pickup', assigned_agent_id: null }],
        },
      });
      hasuraSystemService.getAccount.mockResolvedValue({ id: 'account-1', available_balance: 0 });
      jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
      jest.spyOn(loose(), 'getOrCreateOrderHold').mockResolvedValue({ id: 'hold-1', agent_hold_amount: 0 });
      jest.spyOn(loose(), 'updateOrderHold').mockResolvedValue(undefined);
      jest.spyOn(loose(), 'releaseDroppedAgentHold').mockResolvedValue(undefined);
      await service.dropOrder({ orderId: 'order-123' });
      expect(loose().orderReassignmentService.afterDroppedDesignatedAssignment).toHaveBeenCalledWith(
        'order-123',
        'agent-123',
        'agent-123'
      );
    });

    it('coverage Take that cannot open an offer is unavailable, not an expired open-pool offer', async () => {
      arrangeClaim({ holdAmount: 0, balance: 0 });
      const offers = {
        getActiveOfferForAgent: jest.fn().mockResolvedValue(null),
        dedicatedAcceptAssignment: jest.fn(),
        markOfferLost: jest.fn(),
      };
      loose().orderOffersService = offers;
      loose().designatedFirst = {
        ensureEarlyOfferForAgent: jest.fn().mockResolvedValue(false),
        reopenLateOffer: jest.fn().mockResolvedValue(false),
      };
      const assign = jest.spyOn(loose(), 'assignOrderToAgent').mockResolvedValue({ id: 'order-123' });

      const accept = () => service.acceptOrderOffer({ orderId: 'order-123' });
      const responseOf = async () => {
        const err = await accept().catch((e: unknown) => e);
        expect(err).toBeInstanceOf(HttpException);
        expect((err as HttpException).getStatus()).toBe(HttpStatus.CONFLICT);
        return (err as HttpException).getResponse() as { error?: string; code?: string; message?: string };
      };

      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: { coverage_slot_key: 'morning' },
      });
      await expect(responseOf()).resolves.toMatchObject({
        error: 'DEDICATED_TAKE_UNAVAILABLE',
        code: 'DEDICATED_TAKE_UNAVAILABLE',
        message: expect.stringContaining('dedicated delivery'),
      });
      expect(loose().designatedFirst.ensureEarlyOfferForAgent).toHaveBeenCalledWith('order-123', 'agent-123');
      expect(loose().designatedFirst.reopenLateOffer).toHaveBeenCalledWith('order-123', 'agent-123');
      const coverageCall = hasuraSystemService.executeQuery.mock.calls.find(([q]) =>
        String(q).includes('OfferAcceptCoverage')
      );
      expect(coverageCall?.[1]).toEqual({ id: 'order-123' });

      hasuraSystemService.executeQuery.mockResolvedValue({ orders_by_pk: { coverage_slot_key: null } });
      expect(await responseOf()).toMatchObject({ error: 'OFFER_EXPIRED' });
      hasuraSystemService.executeQuery.mockResolvedValue({ orders_by_pk: { coverage_slot_key: '' } });
      expect(await responseOf()).toMatchObject({ error: 'OFFER_EXPIRED' });
      hasuraSystemService.executeQuery.mockResolvedValue({ orders_by_pk: null });
      expect(await responseOf()).toMatchObject({ error: 'OFFER_EXPIRED' });
      hasuraSystemService.executeQuery.mockRejectedValue(new Error('hasura down'));
      expect(await responseOf()).toMatchObject({ error: 'OFFER_EXPIRED' });

      expect(offers.dedicatedAcceptAssignment).not.toHaveBeenCalled();
      expect(assign).not.toHaveBeenCalled();
    });

    describe('#594 DEV QA N1: an open-pool claim while holding a live dedicated offer', () => {
      const stampOffer = { source: 'dedicated_offer' as const, dedicatedAssignmentId: 'as-9', maxActiveOrders: 2, countOffers: false };
      const offers = (kind: string | null, accept: () => Promise<unknown>) => {
        loose().orderOffersService = {
          getActiveOfferForAgent: jest.fn().mockResolvedValue(kind ? { id: 'of-1', expires_at: 'x', offer_kind: kind } : null),
          dedicatedAcceptAssignment: jest.fn(accept),
          handleOrderAssigned: jest.fn(),
        };
        return loose().orderOffersService;
      };

      it('goes through the dedicated re-check and the capped claim, and is stamped dedicated_offer', async () => {
        arrangeClaim({ holdAmount: 0, balance: 0 });
        jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
        const svc = offers('dedicated', async () => stampOffer);
        hasuraSystemService.executeMutation.mockReset();
        hasuraSystemService.executeMutation.mockImplementation(async (q: string) => (String(q).includes('DedicatedClaimOrder') ? claimed : assigned));
        await service.claimOrder({ orderId: 'order-123' });
        expect(svc.dedicatedAcceptAssignment).toHaveBeenCalledWith('order-123', 'agent-123');
        expect(dedicatedClaims()).toHaveLength(1);
        expect(dedicatedClaims()[0][1]).toMatchObject({ source: 'dedicated_offer', assignmentId: 'as-9', max: 2 });
        expect(assignMutations()).toHaveLength(0);
      });

      it('at the cap the claim is refused (409 DEDICATED_AT_CAPACITY); no uncapped plain assign', async () => {
        arrangeClaim({ holdAmount: 0, balance: 0 });
        offers('dedicated', async () => stampOffer);
        hasuraSystemService.executeMutation.mockReset();
        hasuraSystemService.executeMutation.mockImplementation(async (q: string) => {
          if (String(q).includes('DedicatedClaimOrder')) throw new Error('dedicated_order_cap_exceeded: agent a has 2 of 2');
          return assigned;
        });
        const err = await service.claimOrder({ orderId: 'order-123' }).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(HttpException);
        expect((err as HttpException).getResponse()).toMatchObject({ error: 'DEDICATED_AT_CAPACITY' });
        expect(assignMutations()).toHaveLength(0);
      });

      it('the re-check refusing AT THE CAP blocks the claim (409); nothing is assigned', async () => {
        arrangeClaim({ holdAmount: 0, balance: 0 });
        const refusal = new HttpException({ error: 'DEDICATED_OFFER_INELIGIBLE', reason: 'at_capacity' }, HttpStatus.CONFLICT);
        offers('dedicated', async () => Promise.reject(refusal));
        hasuraSystemService.executeMutation.mockReset();
        hasuraSystemService.executeMutation.mockResolvedValue(assigned);
        await expect(service.claimOrder({ orderId: 'order-123' })).rejects.toBe(refusal);
        expect(assignMutations()).toHaveLength(0);
        expect(dedicatedClaims()).toHaveLength(0);
      });

      it.each([
        ['off_today', { code: 'off_today' }],
        ['inactive assignment', { code: 'assignment_inactive' }],
        ['slot disabled', { code: 'slot_disabled' }],
        ['ineligible, not cap', { error: 'DEDICATED_OFFER_INELIGIBLE', reason: 'contract_unsigned' }],
      ])('any other refusal (%s) falls back to a plain, unstamped claim', async (_l, body) => {
        arrangeClaim({ holdAmount: 0, balance: 0 });
        jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
        const svc = offers('dedicated', async () => Promise.reject(new HttpException(body, HttpStatus.CONFLICT)));
        hasuraSystemService.executeMutation.mockReset();
        hasuraSystemService.executeMutation.mockResolvedValue(assigned);
        await expect(service.claimOrder({ orderId: 'order-123' })).resolves.toMatchObject({ success: true });
        expect(svc.dedicatedAcceptAssignment).toHaveBeenCalledTimes(1);
        expect(dedicatedClaims()).toHaveLength(0);
        expect(assignMutations()).toHaveLength(1);
        expect(assignMutations()[0][0]).not.toContain('assignment_source');
      });

      it('a standard offer (or none) keeps the unstamped open-pool claim', async () => {
        for (const kind of ['standard', null]) {
          arrangeClaim({ holdAmount: 0, balance: 0 });
          jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
          const svc = offers(kind, async () => stampOffer);
          hasuraSystemService.executeMutation.mockReset();
          hasuraSystemService.executeMutation.mockResolvedValue(assigned);
          await service.claimOrder({ orderId: 'order-123' });
          expect(svc.dedicatedAcceptAssignment).not.toHaveBeenCalled();
          expect(dedicatedClaims()).toHaveLength(0);
          expect(assignMutations()[0][0]).not.toContain('assignment_source');
        }
      });
    });

    it('#594 DEV QA F1: a lost accept closes the caller\'s offer via markOfferLost (not expired)', async () => {
      arrangeClaim({ holdAmount: 0, balance: 0 });
      const offers = {
        getActiveOfferForAgent: jest.fn().mockResolvedValue({ id: 'offer-1', expires_at: 'x', offer_kind: 'standard' }),
        dedicatedAcceptAssignment: jest.fn(),
        markOfferLost: jest.fn(),
      };
      loose().orderOffersService = offers;
      jest.spyOn(loose(), 'assignOrderToAgent').mockRejectedValue(
        new HttpException({ error: 'ALREADY_ASSIGNED' }, HttpStatus.CONFLICT)
      );
      await expect(service.acceptOrderOffer({ orderId: 'order-123' })).rejects.toBeInstanceOf(HttpException);
      expect(offers.markOfferLost).toHaveBeenCalledWith('order-123', 'agent-123');
    });

    it('accepting a standard offer runs no dedicated re-check', async () => {
      arrangeClaim({ holdAmount: 0, balance: 0 });
      jest.spyOn(loose(), 'createStatusHistoryEntry').mockResolvedValue(undefined);
      const offers = {
        getActiveOfferForAgent: jest.fn().mockResolvedValue({ id: 'offer-1', expires_at: 'x', offer_kind: 'standard' }),
        dedicatedAcceptAssignment: jest.fn(),
      };
      loose().orderOffersService = offers;
      const assign = jest.spyOn(loose(), 'assignOrderToAgent').mockResolvedValue({ id: 'order-123' });
      await service.acceptOrderOffer({ orderId: 'order-123' });
      expect(offers.dedicatedAcceptAssignment).not.toHaveBeenCalled();
      expect(assign).toHaveBeenCalledWith('order-123', 'agent-123', 'assigned_to_agent', undefined);
    });

    it('decline passes a known reason through, blank as null, and refuses an unknown one', async () => {
      hasuraUserService.getUser.mockResolvedValue(agentUser);
      const offers = { declineOffer: jest.fn().mockResolvedValue(undefined) };
      loose().orderOffersService = offers;
      await service.declineOrderOffer({ orderId: 'o-1', reason: 'not_enough_balance' });
      await service.declineOrderOffer({ orderId: 'o-1', reason: ' ' });
      await service.declineOrderOffer({ orderId: 'o-1' });
      expect(offers.declineOffer.mock.calls).toEqual([
        ['o-1', 'agent-123', 'not_enough_balance'],
        ['o-1', 'agent-123', null],
        ['o-1', 'agent-123', null],
      ]);
      await expect(service.declineOrderOffer({ orderId: 'o-1', reason: 'lazy' })).rejects.toMatchObject({
        status: HttpStatus.BAD_REQUEST,
        response: expect.objectContaining({ error: 'INVALID_DECLINE_REASON' }),
      });
      expect(offers.declineOffer).toHaveBeenCalledTimes(3);
    });

    describe('#594 PR 6 releaseDedicatedAutoAssignment (AC-A6b)', () => {
      const reassign = () => module.get(OrderReassignmentService) as unknown as { releaseDedicatedAutoAssignment: jest.Mock };
      beforeEach(() => {
        hasuraUserService.getUser.mockResolvedValue(agentUser);
        hasuraUserService.sessionPersonaContext.mockReturnValue({ jwtDefaultRole: 'agent', jwtAllowedRoles: ['agent'] });
        reassign().releaseDedicatedAutoAssignment.mockReset();
      });

      it('releases as the calling agent with the parsed reason', async () => {
        reassign().releaseDedicatedAutoAssignment.mockResolvedValue({ success: true, message: 'released' });
        await expect(service.releaseDedicatedAutoAssignment('order-1', ' busy ')).resolves.toEqual({
          success: true,
          message: 'released',
        });
        expect(reassign().releaseDedicatedAutoAssignment).toHaveBeenCalledWith('order-1', 'agent-123', 'busy');
        await service.releaseDedicatedAutoAssignment('order-1', undefined);
        expect(reassign().releaseDedicatedAutoAssignment).toHaveBeenLastCalledWith('order-1', 'agent-123', null);
      });

      it('an unknown reason is a 400 before anything is released', async () => {
        await expect(service.releaseDedicatedAutoAssignment('order-1', 'lazy')).rejects.toMatchObject({
          status: 400,
          response: expect.objectContaining({ error: 'INVALID_DECLINE_REASON' }),
        });
        expect(reassign().releaseDedicatedAutoAssignment).not.toHaveBeenCalled();
      });

      it.each([
        ['unavailable', 404, 'DEDICATED_RELEASE_UNAVAILABLE', 'Cette commande ne peut pas être libérée.'],
        [
          'dedicated_disabled',
          409,
          'DEDICATED_DISABLED',
          'Les livraisons dédiées sont désactivées pour le moment : cette commande ne peut pas être libérée.',
        ],
        ['not_assigned', 409, 'DEDICATED_RELEASE_NOT_ASSIGNED', "Cette commande ne vous est plus attribuée, ou elle a déjà été récupérée."],
        [
          'not_auto_assigned',
          409,
          'DEDICATED_RELEASE_NOT_AUTO_ASSIGNED',
          'Seule une commande que RendaSua vous a attribuée automatiquement peut être libérée.',
        ],
        ['window_closed', 409, 'DEDICATED_RELEASE_WINDOW_CLOSED', 'Les 2 minutes pour libérer cette commande sont écoulées.'],
        ['release_failed', 500, 'DEDICATED_RELEASE_FAILED', "Nous n'avons pas pu libérer cette commande. Veuillez réessayer."],
        ['release_lost', 409, 'DEDICATED_RELEASE_LOST', 'Cette commande a été libérée et un autre livreur l’a prise.'],
      ])('refusal %s -> %i %s, code plus a message in the default language', async (refusal, status, error, message) => {
        reassign().releaseDedicatedAutoAssignment.mockResolvedValue({ success: false, refusal, message: 'internal' });
        await expect(service.releaseDedicatedAutoAssignment('order-1', null)).rejects.toMatchObject({
          status,
          response: { message, error, code: error, reason: refusal },
        });
      });

      it("the refusal message follows the agent's saved language", async () => {
        hasuraUserService.getUser.mockResolvedValue({ ...agentUser, preferred_language: 'en' });
        reassign().releaseDedicatedAutoAssignment.mockResolvedValue({ success: false, refusal: 'window_closed', message: 'x' });
        await expect(service.releaseDedicatedAutoAssignment('order-1', null)).rejects.toMatchObject({
          response: expect.objectContaining({ code: 'DEDICATED_RELEASE_WINDOW_CLOSED', message: 'The 2 minutes to release this order are over.' }),
        });
        hasuraUserService.getUser.mockResolvedValue({ ...agentUser, preferred_language: 'en-US' });
        reassign().releaseDedicatedAutoAssignment.mockResolvedValue({ success: false, refusal: 'dedicated_disabled', message: 'x' });
        await expect(service.releaseDedicatedAutoAssignment('order-1', null)).rejects.toMatchObject({
          response: expect.objectContaining({
            code: 'DEDICATED_DISABLED',
            message: 'Dedicated deliveries are turned off for now, so this order cannot be released.',
          }),
        });
      });

      it('only agents can release', async () => {
        hasuraUserService.getUser.mockResolvedValue(mockClientUser);
        hasuraUserService.sessionPersonaContext.mockReturnValue({ jwtDefaultRole: 'client', jwtAllowedRoles: ['client'] });
        await expect(service.releaseDedicatedAutoAssignment('order-1', null)).rejects.toBeDefined();
        expect(reassign().releaseDedicatedAutoAssignment).not.toHaveBeenCalled();
      });

      it('an agent account acting in another persona gets 403', async () => {
        hasuraUserService.getUser.mockResolvedValue({ ...agentUser, active_persona: 'client', client: { id: 'c-1', user_id: 'agent-123' } });
        hasuraUserService.sessionPersonaContext.mockReturnValue({ jwtDefaultRole: 'client', jwtAllowedRoles: ['client', 'agent'] });
        await expect(service.releaseDedicatedAutoAssignment('order-1', null)).rejects.toMatchObject({ status: 403 });
        expect(reassign().releaseDedicatedAutoAssignment).not.toHaveBeenCalled();
      });
    });

    describe('remindBusinessToConfirmCoveredOrder', () => {
      const orderRow = (over: Record<string, unknown> = {}) => ({
        id: 'order-9',
        order_number: 'ORD-9',
        coverage_slot_key: 'evening',
        business: { user_id: 'biz-user', user: { preferred_language: 'fr' } },
        business_location: { address: { country: 'CM' } },
        delivery_time_windows: [{ preferred_date: '2026-10-20', is_confirmed: false }],
        ...over,
      });
      const run = async (row: unknown, flag = true) => {
        const notices = { sendDedicatedOrderNotice: jest.fn().mockResolvedValue(undefined) };
        loose().notificationsService = notices;
        const isEnabled = jest.fn(async (country?: string | null) => flag && country === 'CM');
        loose().dedicatedAgentsConfig = { isEnabled };
        hasuraSystemService.executeQuery.mockReset();
        hasuraSystemService.executeQuery.mockResolvedValue({ orders_by_pk: row });
        await service.remindBusinessToConfirmCoveredOrder('order-9');
        return notices.sendDedicatedOrderNotice;
      };

      it('covered order with an unconfirmed window: reminds the business owner in their language', async () => {
        const send = await run(orderRow());
        expect(send).toHaveBeenCalledWith({
          userId: 'biz-user',
          title: 'Confirmez le créneau de livraison',
          body: "Commande ORD-9 : un livreur dédié couvre Soir le 2026-10-20. Confirmez le créneau pour qu'il soit envoyé.",
          messageType: 'DEDICATED_COVERAGE_CONFIRM_REMINDER',
          orderId: 'order-9',
          event: 'dedicated.confirm_window_reminder',
          persona: 'business',
        });
      });

      it('no reminder once confirmed, without coverage_slot_key, or with the flag off', async () => {
        expect(await run(orderRow({ delivery_time_windows: [{ preferred_date: '2026-10-20', is_confirmed: true }] }))).not.toHaveBeenCalled();
        expect(await run(orderRow({ coverage_slot_key: null }))).not.toHaveBeenCalled();
        expect(await run(orderRow(), false)).not.toHaveBeenCalled();
        expect(await run(orderRow({ delivery_time_windows: [] }))).not.toHaveBeenCalled();
      });

      it('never throws', async () => {
        loose().dedicatedAgentsConfig = { isEnabled: jest.fn() };
        hasuraSystemService.executeQuery.mockReset();
        hasuraSystemService.executeQuery.mockRejectedValue(new Error('db down'));
        await expect(service.remindBusinessToConfirmCoveredOrder('order-9')).resolves.toBeUndefined();
      });
    });
  });

  describe('switchToPickup', () => {
    const switchOrder = {
      ...mockOrder,
      current_status: 'ready_for_pickup',
      fulfillment_method: 'delivery',
      payment_status: 'paid',
      payment_source: 'wallet',
      payment_timing: 'pay_now',
      base_delivery_fee: 10,
      per_km_delivery_fee: 5,
      total_amount: 55,
      subtotal: 40,
      dispatch_exhausted_at: '2026-08-01T12:00:00Z',
      assigned_agent_id: null,
      client: { user_id: 'client-456', id: 'client-123' },
    };

    it('releases prepaid delivery hold and zeros hold delivery_fees', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      accountsService.registerTransaction.mockResolvedValue({ success: true });
      hasuraSystemService.getAccount.mockResolvedValue({ id: 'acct-client' });
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetOrder') || query.includes('orders_by_pk')) {
          return { orders_by_pk: switchOrder };
        }
        if (query.includes('OrderItemsPickupEligibility')) {
          return {
            order_items: [
              { business_inventory: { item: { pay_at_pickup_enabled: true } } },
            ],
          };
        }
        if (query.includes('FindOrderHold') || query.includes('order_holds')) {
          return {
            order_holds: [{ id: 'hold-1', delivery_fees: 15, client_hold_amount: 40 }],
          };
        }
        return {};
      });
      hasuraSystemService.executeMutation.mockImplementation(async (mutation: string) => {
        if (mutation.includes('SwitchToPickup')) {
          return { update_orders: { affected_rows: 1 } };
        }
        if (mutation.includes('UpdateOrderHold') || mutation.includes('order_holds')) {
          return { update_order_holds_by_pk: { id: 'hold-1', delivery_fees: 0 } };
        }
        return {};
      });

      const result = await service.switchToPickup('order-123');

      expect(result.success).toBe(true);
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          accountId: 'acct-client',
          amount: 15,
          transactionType: 'release',
          referenceId: 'order-123',
        })
      );
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('SwitchToPickup'),
        expect.objectContaining({ id: 'order-123', total: 40 })
      );
      const switchCallIndex = hasuraSystemService.executeMutation.mock.calls.findIndex(
        ([mutation]) => String(mutation).includes('SwitchToPickup')
      );
      expect(
        hasuraSystemService.executeMutation.mock.invocationCallOrder[
          switchCallIndex
        ]
      ).toBeLessThan(accountsService.registerTransaction.mock.invocationCallOrder[0]);
    });

    describe('pickup commission (all fulfillment types share same rate)', () => {
      it('does not refund commission on switchToPickup because pickup shares the same rate as delivery', async () => {
        const netOrder = {
          ...switchOrder,
          currency: 'XAF',
          base_delivery_fee: 10,
          per_km_delivery_fee: 5,
          subtotal: 3210,
          total_amount: 3325,
          pricing_version: 2,
          commission_rate_bps: 700,
          commission_amount: 210,
          commission_promo_applied: false,
          commission_tax_amount: 0,
          client_charged_total: 3325,
          order_items: [
            {
              id: 'line-1',
              quantity: 3,
              unit_price: 1070,
              total_price: 3210,
              merchant_unit_price: 1000,
              commission_amount: 210,
              commission_tax_amount: 0,
            },
          ],
        };
        hasuraUserService.getUser.mockResolvedValue(mockClientUser);
        hasuraUserService.sessionPersonaContext.mockReturnValue({
          jwtDefaultRole: 'client',
          jwtAllowedRoles: ['client'],
        });
        accountsService.registerTransaction.mockResolvedValue({ success: true });
        hasuraSystemService.getAccount.mockResolvedValue({ id: 'acct-client' });
        hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
          if (query.includes('GetOrder') || query.includes('orders_by_pk')) {
            return { orders_by_pk: netOrder };
          }
          if (query.includes('OrderItemsPickupEligibility')) {
            return {
              order_items: [
                { business_inventory: { item: { pay_at_pickup_enabled: true } } },
              ],
            };
          }
          if (query.includes('FindOrderHold') || query.includes('order_holds')) {
            return {
              order_holds: [{ id: 'hold-1', delivery_fees: 15, client_hold_amount: 3210 }],
            };
          }
          return {};
        });
        hasuraSystemService.executeMutation.mockImplementation(async (mutation: string) => {
          if (mutation.includes('SwitchToPickup')) {
            return { update_orders: { affected_rows: 1 } };
          }
          if (mutation.includes('UpdateOrderHold') || mutation.includes('order_holds')) {
            return { update_order_holds_by_pk: { id: 'hold-1', delivery_fees: 0 } };
          }
          return {};
        });
        const result = await service.switchToPickup(netOrder.id);
        expect(result.success).toBe(true);
        const commReleaseCalls = accountsService.registerTransaction.mock.calls.filter(
          (c: any[]) => String(c[0]?.idempotencyKey ?? '').includes('commission-release')
        );
        expect(commReleaseCalls).toHaveLength(0);
      });
    });

    it('does not release a hold for authorized card orders without prepaid holds', async () => {
      const authorizedOrder = {
        ...switchOrder,
        payment_status: 'authorized',
        payment_source: 'credit_card',
      };
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetOrder') || query.includes('orders_by_pk')) {
          return { orders_by_pk: authorizedOrder };
        }
        if (query.includes('OrderItemsPickupEligibility')) {
          return {
            order_items: [
              { business_inventory: { item: { pay_at_pickup_enabled: true } } },
            ],
          };
        }
        if (query.includes('FindOrderHold') || query.includes('order_holds')) {
          return { order_holds: [] };
        }
        return {};
      });
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_orders: { affected_rows: 1 },
      });

      await service.switchToPickup('order-123');

      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
    });

    it('rolls back the pickup claim when wallet release fails', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      accountsService.registerTransaction.mockResolvedValue({
        success: false,
        error: 'Insufficient withheld funds',
      });
      hasuraSystemService.getAccount.mockResolvedValue({ id: 'acct-client' });
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetOrder') || query.includes('orders_by_pk')) {
          return { orders_by_pk: switchOrder };
        }
        if (query.includes('OrderItemsPickupEligibility')) {
          return {
            order_items: [
              { business_inventory: { item: { pay_at_pickup_enabled: true } } },
            ],
          };
        }
        if (query.includes('FindOrderHold') || query.includes('order_holds')) {
          return {
            order_holds: [{ id: 'hold-1', delivery_fees: 15, client_hold_amount: 40 }],
          };
        }
        return {};
      });
      hasuraSystemService.executeMutation.mockImplementation(async (mutation: string) => {
        if (mutation.includes('SwitchToPickup')) {
          return { update_orders: { affected_rows: 1 } };
        }
        if (mutation.includes('RevertSwitchToPickup')) {
          return { update_orders_by_pk: { id: 'order-123' } };
        }
        if (mutation.includes('UpdateOrderHold') || mutation.includes('order_holds')) {
          return { update_order_holds_by_pk: { id: 'hold-1' } };
        }
        return {};
      });

      await expect(service.switchToPickup('order-123')).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
      });
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('RevertSwitchToPickup'),
        expect.objectContaining({
          id: 'order-123',
          fulfillmentMethod: 'delivery',
          total: 55,
        })
      );
    });

    it('conflicts when another actor already claimed the pickup switch', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetOrder') || query.includes('orders_by_pk')) {
          return { orders_by_pk: switchOrder };
        }
        if (query.includes('OrderItemsPickupEligibility')) {
          return {
            order_items: [
              { business_inventory: { item: { pay_at_pickup_enabled: true } } },
            ],
          };
        }
        if (query.includes('FindOrderHold') || query.includes('order_holds')) {
          return { order_holds: [] };
        }
        return {};
      });
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_orders: { affected_rows: 0 },
      });

      await expect(service.switchToPickup('order-123')).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
      });
      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
    });

    it('keeps the merchandise total when delivery was already waived', async () => {
      const waivedOrder = {
        ...switchOrder,
        delivery_fee_waived: true,
        base_delivery_fee: 500,
        per_km_delivery_fee: 300,
        subtotal: 70000,
        total_amount: 70000,
        payment_status: 'authorized',
        payment_source: 'credit_card',
      };
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetOrder') || query.includes('orders_by_pk')) {
          return { orders_by_pk: waivedOrder };
        }
        if (query.includes('OrderItemsPickupEligibility')) {
          return {
            order_items: [
              { business_inventory: { item: { pay_at_pickup_enabled: true } } },
            ],
          };
        }
        if (query.includes('FindOrderHold') || query.includes('order_holds')) {
          return { order_holds: [{ id: 'hold-1', delivery_fees: 0 }] };
        }
        return {};
      });
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_orders: { affected_rows: 1 },
      });

      await service.switchToPickup('order-123');

      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('SwitchToPickup'),
        expect.objectContaining({ id: 'order-123', total: 70000 })
      );
      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
    });
  });

  describe('cancelOrderAsAdmin', () => {
    const openOrder = {
      ...mockOrder,
      current_status: 'assigned_to_agent',
      payment_source: 'credit_card',
      payment_status: 'authorized',
      order_items: [],
    };

    // The step engine (#627 C4/C7/C8/I2) is covered in admin-cancel.service.spec.ts.
    it('rejects cancel of an already terminal order', async () => {
      jest.spyOn(service as any, 'getOrderDetails').mockResolvedValue({
        ...openOrder,
        current_status: 'cancelled',
      });

      await expect(service.cancelOrderAsAdmin('order-123')).rejects.toMatchObject(
        { status: HttpStatus.CONFLICT, response: expect.objectContaining({ error: 'ORDER_ALREADY_CANCELLED' }) }
      );
      expect(orderStatusService.updateOrderStatus).not.toHaveBeenCalled();
    });

    it('#627 C2: a lost CAS (409) releases nothing and runs no side effects', async () => {
      jest.spyOn(service as any, 'getOrderDetails').mockResolvedValue(openOrder);
      hasuraUserService.getUser.mockResolvedValue({ id: 'admin-1' } as any);
      const releaseStripe = jest.spyOn(service as any, 'releaseStripeAuthorizationIfNeeded').mockResolvedValue(undefined);
      const sideEffects = jest.spyOn(service as any, 'runOrderCancellationSideEffects').mockResolvedValue(undefined);
      const persistMeta = jest.spyOn(service as any, 'persistCancellationMetadata').mockResolvedValue(undefined);
      // QA #642 M1: the progress row is written before the CAS and removed when the CAS loses.
      const ops: string[] = [];
      (hasuraSystemService.executeQuery as jest.Mock).mockImplementation(async (q: string) => {
        ops.push(/(?:query|mutation) (\w+)/.exec(q)?.[1] ?? '?');
        return { order_events: [] };
      });
      (hasuraSystemService.executeMutation as jest.Mock).mockImplementation(async (q: string) => {
        const op = /(?:query|mutation) (\w+)/.exec(q)?.[1] ?? '?';
        ops.push(op);
        if (op === 'InsertAdminCancelProgress') return { insert_order_events_one: { id: 'ev-1' } };
        if (op === 'DeleteAdminCancelProgress') return { delete_order_events: { affected_rows: 1 } };
        throw new Error(`unexpected ${op}`);
      });
      orderStatusService.updateOrderStatus.mockRejectedValueOnce(new HttpException('moved', HttpStatus.CONFLICT));
      await expect(service.cancelOrderAsAdmin('order-123', 'r', 'confirmed')).rejects.toMatchObject({ status: HttpStatus.CONFLICT });
      expect(ops).toEqual(['AdminCancelProgress', 'InsertAdminCancelProgress', 'DeleteAdminCancelProgress']);
      expect(orderStatusService.updateOrderStatus).toHaveBeenCalledWith('order-123', 'cancelled', expect.objectContaining({ expectedFromStatus: 'confirmed' }));
      expect(releaseStripe).not.toHaveBeenCalled();
      expect(sideEffects).not.toHaveBeenCalled();
      expect(persistMeta).not.toHaveBeenCalled();
    });

    it.each(['picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'complete'])(
      'refuses a %s order (after pickup) with nothing released',
      async (status) => {
        jest.spyOn(service as any, 'getOrderDetails').mockResolvedValue({ ...openOrder, current_status: status });
        const releaseStripe = jest.spyOn(service as any, 'releaseStripeAuthorizationIfNeeded').mockResolvedValue(undefined);
        await expect(service.cancelOrderAsAdmin('order-123', 'r')).rejects.toMatchObject({
          status: HttpStatus.CONFLICT,
          response: expect.objectContaining({ error: 'ORDER_ALREADY_PICKED_UP' }),
        });
        expect(releaseStripe).not.toHaveBeenCalled();
        expect(orderStatusService.updateOrderStatus).not.toHaveBeenCalled();
      }
    );
  });

  describe('finalizeDepositAfterCallback', () => {
    const depositTxnId = '99a3bd0d-262c-4d4c-80da-5071b4bfbfa2';
    const depositOrder = {
      id: 'order-uuid-123',
      order_number: '49520979',
      current_status: 'pending_payment',
      deposit_status: 'pending',
      deposit_amount: 2000,
      total_amount: 10000,
      currency: 'XAF',
      client: { user_id: 'client-user-1' },
      deposit_mobile_payment_transaction_id: depositTxnId,
    };

    beforeEach(() => {
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue(depositOrder);
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'acct-client',
      } as any);
      (service as any).depositLedgerService.creditAndHoldDeposit = jest
        .fn()
        .mockResolvedValue(undefined);
      (service as any).depositLedgerService.ensureDepositHeld.mockClear();
      (service as any).depositRefundService.refundDeposit.mockClear();
      (service as any).depositRefundService.refundDeposit.mockResolvedValue({
        success: true,
      });
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_orders: { affected_rows: 1 },
      });
      configService.get.mockImplementation((key: string) => {
        if (key === 'notification') {
          return { orderStatusChangeEnabled: false };
        }
        return undefined;
      });
    });

    it('credits and holds the client wallet using the MoMo transaction uuid', async () => {
      await service.finalizeDepositAfterCallback('49520979', depositTxnId);

      expect(
        (service as any).depositLedgerService.creditAndHoldDeposit
      ).toHaveBeenCalledWith({
        clientAccountId: 'acct-client',
        amount: 2000,
        orderNumber: '49520979',
        depositTransactionId: depositTxnId,
      });
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('CasActivatePaidDeposit'),
        expect.objectContaining({
          orderId: 'order-uuid-123',
          liveStatuses: ['pending_payment', 'pending'],
          pendingDeposit: ['pending', 'failed'],
        })
      );
      expect(
        (service as any).depositRefundService.refundDeposit
      ).not.toHaveBeenCalled();
    });

    it('does not mark deposit paid when credit+hold fails', async () => {
      (service as any).depositLedgerService.creditAndHoldDeposit = jest
        .fn()
        .mockRejectedValue(new Error('hold failed'));

      await expect(
        service.finalizeDepositAfterCallback('49520979', depositTxnId)
      ).rejects.toThrow('hold failed');
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
    });

    it('credits then refunds a late deposit on a cancelled order without resurrecting', async () => {
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          ...depositOrder,
          current_status: 'cancelled',
        });

      await service.finalizeDepositAfterCallback('49520979', depositTxnId);

      expect(
        (service as any).depositLedgerService.creditAndHoldDeposit
      ).toHaveBeenCalled();
      expect(
        (service as any).depositRefundService.refundDeposit
      ).toHaveBeenCalledWith('order-uuid-123', { allowAfterLock: true });
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('MarkDepositCapturedOnly'),
        expect.objectContaining({ orderId: 'order-uuid-123' })
      );
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalledWith(
        expect.stringContaining('CasActivatePaidDeposit'),
        expect.anything()
      );
    });

    it('refunds without resurrecting when the live CAS loses to cancel', async () => {
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValueOnce(depositOrder)
        .mockResolvedValueOnce({
          ...depositOrder,
          current_status: 'cancelled',
        });
      hasuraSystemService.executeMutation.mockImplementation(
        (mutation: string) => {
          if (String(mutation).includes('CasActivatePaidDeposit')) {
            return Promise.resolve({ update_orders: { affected_rows: 0 } });
          }
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
      );

      await service.finalizeDepositAfterCallback('49520979', depositTxnId);

      expect(
        (service as any).depositLedgerService.creditAndHoldDeposit
      ).toHaveBeenCalled();
      expect(
        (service as any).depositRefundService.refundDeposit
      ).toHaveBeenCalledWith('order-uuid-123', { allowAfterLock: true });
    });

    it('does not refund when the live CAS loses to a concurrent SUCCESS winner', async () => {
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValueOnce(depositOrder)
        .mockResolvedValueOnce({
          ...depositOrder,
          current_status: 'pending',
          deposit_status: 'paid',
        });
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_orders: { affected_rows: 0 },
      });

      await service.finalizeDepositAfterCallback('49520979', depositTxnId);

      expect(
        (service as any).depositLedgerService.creditAndHoldDeposit
      ).toHaveBeenCalled();
      expect(
        (service as any).depositRefundService.refundDeposit
      ).not.toHaveBeenCalled();
      expect(
        (service as any).depositLedgerService.ensureDepositHeld
      ).toHaveBeenCalled();
    });

    it('fails closed without refund when CAS loses on a live unpaid order', async () => {
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValueOnce(depositOrder)
        .mockResolvedValueOnce(depositOrder);
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_orders: { affected_rows: 0 },
      });

      await service.finalizeDepositAfterCallback('49520979', depositTxnId);

      expect(
        (service as any).depositRefundService.refundDeposit
      ).not.toHaveBeenCalled();
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalledWith(
        expect.stringContaining('MarkDepositCapturedOnly'),
        expect.anything()
      );
    });

    it.each(['failed', 'refunded'] as const)(
      'refunds a late deposit on a %s order without resurrecting',
      async (status) => {
        jest
          .spyOn(service as any, 'requireOrderDetailsByNumber')
          .mockResolvedValue({
            ...depositOrder,
            current_status: status,
          });

        await service.finalizeDepositAfterCallback('49520979', depositTxnId);

        expect(
          (service as any).depositRefundService.refundDeposit
        ).toHaveBeenCalledWith('order-uuid-123', { allowAfterLock: true });
        expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
          expect.stringContaining('MarkDepositCapturedOnly'),
          expect.objectContaining({ orderId: 'order-uuid-123' })
        );
        expect(hasuraSystemService.executeMutation).not.toHaveBeenCalledWith(
          expect.stringContaining('CasActivatePaidDeposit'),
          expect.anything()
        );
      }
    );

    it('refunds an already-paid deposit on a cancelled order without resurrecting', async () => {
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          ...depositOrder,
          deposit_status: 'paid',
          current_status: 'cancelled',
        });

      await service.finalizeDepositAfterCallback('49520979', depositTxnId);

      expect(
        (service as any).depositLedgerService.creditAndHoldDeposit
      ).not.toHaveBeenCalled();
      expect(
        (service as any).depositLedgerService.ensureDepositHeld
      ).toHaveBeenCalled();
      expect(
        (service as any).depositRefundService.refundDeposit
      ).toHaveBeenCalledWith('order-uuid-123', { allowAfterLock: true });
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalledWith(
        expect.stringContaining('CasActivatePaidDeposit'),
        expect.anything()
      );
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalledWith(
        expect.stringContaining('MarkDepositCapturedOnly'),
        expect.anything()
      );
    });

    it('repairs a missing hold on an already-paid live order without refunding', async () => {
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          ...depositOrder,
          deposit_status: 'paid',
          current_status: 'pending',
        });

      await service.finalizeDepositAfterCallback('49520979', depositTxnId);

      expect(
        (service as any).depositLedgerService.ensureDepositHeld
      ).toHaveBeenCalled();
      expect(
        (service as any).depositRefundService.refundDeposit
      ).not.toHaveBeenCalled();
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
    });

    it('rejects a deposit callback whose transaction id does not match the order', async () => {
      await expect(
        service.finalizeDepositAfterCallback(
          '49520979',
          'aa000000-0000-4000-8000-000000000001'
        )
      ).rejects.toThrow(/mismatch/i);
      expect(
        (service as any).depositLedgerService.creditAndHoldDeposit
      ).not.toHaveBeenCalled();
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
    });

    it('fails closed when late-deposit refund is not idempotent', async () => {
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          ...depositOrder,
          current_status: 'cancelled',
        });
      (service as any).depositRefundService.refundDeposit.mockResolvedValue({
        success: false,
        errorCode: 'REFUND_ERROR',
        message: 'wallet down',
      });

      await expect(
        service.finalizeDepositAfterCallback('49520979', depositTxnId)
      ).rejects.toThrow('wallet down');
    });

    it('treats already-refunded late deposits as success', async () => {
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          ...depositOrder,
          current_status: 'cancelled',
        });
      (service as any).depositRefundService.refundDeposit.mockResolvedValue({
        success: false,
        errorCode: 'ALREADY_REFUNDED',
      });

      await expect(
        service.finalizeDepositAfterCallback('49520979', depositTxnId)
      ).resolves.toBeUndefined();
    });

    it('treats uncaptured late deposits as success', async () => {
      jest
        .spyOn(service as any, 'requireOrderDetailsByNumber')
        .mockResolvedValue({
          ...depositOrder,
          current_status: 'cancelled',
        });
      (service as any).depositRefundService.refundDeposit.mockResolvedValue({
        success: false,
        errorCode: 'DEPOSIT_NOT_CAPTURED',
      });

      await expect(
        service.finalizeDepositAfterCallback('49520979', depositTxnId)
      ).resolves.toBeUndefined();
    });

    it('fails closed when the client wallet account is missing', async () => {
      hasuraSystemService.getAccount.mockResolvedValue(null);

      await expect(
        service.finalizeDepositAfterCallback('49520979', depositTxnId)
      ).rejects.toThrow(/No account found/);
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
      expect(
        (service as any).depositRefundService.refundDeposit
      ).not.toHaveBeenCalled();
    });
  });

  describe('handleDepositOnCancellation', () => {
    const paidOrder = {
      deposit_status: 'paid',
      deposit_amount: 500,
      fulfillment_method: 'delivery',
    };

    beforeEach(() => {
      (service as any).depositRefundService.refundDeposit.mockClear();
      (service as any).depositRefundService.forfeitDeposit.mockClear();
      (service as any).depositCalculationService.isAfterRefundLockPoint =
        jest.fn();
    });

    it('refunds after lock for business and system cancels', async () => {
      (service as any).depositCalculationService.isAfterRefundLockPoint
        .mockReturnValue(true);

      await (service as any).handleDepositOnCancellation(
        paidOrder,
        'order-1',
        'out_for_delivery',
        'business'
      );
      await (service as any).handleDepositOnCancellation(
        paidOrder,
        'order-1',
        'out_for_delivery',
        'system'
      );

      expect(
        (service as any).depositRefundService.refundDeposit
      ).toHaveBeenNthCalledWith(1, 'order-1', { allowAfterLock: true });
      expect(
        (service as any).depositRefundService.refundDeposit
      ).toHaveBeenNthCalledWith(2, 'order-1', { allowAfterLock: true });
      expect(
        (service as any).depositRefundService.forfeitDeposit
      ).not.toHaveBeenCalled();
    });

    const unpaidPickup = {
      ...paidOrder,
      fulfillment_method: 'pickup',
      payment_timing: 'pay_at_pickup',
      payment_status: 'pending',
    };

    it('forfeits on a merchant no-show of an unpaid pay-at-pickup order, attributed to the store user', async () => {
      (service as any).depositCalculationService.isAfterRefundLockPoint
        .mockReturnValue(true);

      await (service as any).handleDepositOnCancellation(
        unpaidPickup,
        'order-1',
        'ready_for_pickup',
        'business',
        'did not collect',
        'client_no_show',
        'store-user-1'
      );

      expect(
        (service as any).depositRefundService.forfeitDeposit
      ).toHaveBeenCalledWith('order-1', 'customer_no_show_pickup', {
        forfeitedByUserId: 'store-user-1',
      });
      expect(
        (service as any).depositRefundService.refundDeposit
      ).not.toHaveBeenCalled();
    });

    it('never forfeits a no-show on a paid, pay-after-confirm or delivery order', async () => {
      (service as any).depositCalculationService.isAfterRefundLockPoint
        .mockReturnValue(true);
      const cases = [
        { ...unpaidPickup, payment_status: 'paid' },
        { ...unpaidPickup, pay_after_merchant_confirm: true },
        { ...unpaidPickup, payment_timing: 'pay_now' },
        { ...paidOrder, payment_timing: 'pay_at_delivery', payment_status: 'pending' },
      ];
      for (const order of cases) {
        await (service as any).handleDepositOnCancellation(
          order,
          'order-1',
          order.fulfillment_method === 'delivery' ? 'out_for_delivery' : 'ready_for_pickup',
          'business',
          undefined,
          'client_no_show'
        );
      }

      expect(
        (service as any).depositRefundService.forfeitDeposit
      ).not.toHaveBeenCalled();
      // Business-cancel rule instead (refund is refused later if the deposit is applied).
      expect(
        (service as any).depositRefundService.refundDeposit
      ).toHaveBeenCalledTimes(cases.length);
    });

    it('still refunds a no-show before the lock point', async () => {
      (service as any).depositCalculationService.isAfterRefundLockPoint
        .mockReturnValue(false);

      await (service as any).handleDepositOnCancellation(
        {
          ...paidOrder,
          fulfillment_method: 'pickup',
        },
        'order-1',
        'confirmed',
        'business',
        undefined,
        'client_no_show'
      );

      expect(
        (service as any).depositRefundService.refundDeposit
      ).toHaveBeenCalledWith('order-1', { allowAfterLock: true });
      expect(
        (service as any).depositRefundService.forfeitDeposit
      ).not.toHaveBeenCalled();
    });

    it('passes client_no_show through cancellation side effects', async () => {
      const handle = jest
        .spyOn(service as any, 'handleDepositOnCancellation')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'updateReservedQuantities')
        .mockResolvedValue(undefined);
      (service as any).orderQueueService = {
        sendOrderCancelledMessage: jest.fn().mockResolvedValue(undefined),
      };

      await (service as any).runOrderCancellationSideEffects(
        { order_items: [] },
        'order-1',
        'ready_for_pickup',
        'business',
        'left a note',
        'client_no_show'
      );

      expect(handle).toHaveBeenCalledWith(
        { order_items: [] },
        'order-1',
        'ready_for_pickup',
        'business',
        'left a note',
        'client_no_show',
        undefined
      );
    });

    it('forfeits after lock and refunds before lock for client cancel', async () => {
      const lock =
        (service as any).depositCalculationService.isAfterRefundLockPoint;
      lock.mockReturnValueOnce(true).mockReturnValueOnce(false);

      await (service as any).handleDepositOnCancellation(
        paidOrder,
        'order-1',
        'out_for_delivery',
        'client'
      );
      await (service as any).handleDepositOnCancellation(
        paidOrder,
        'order-1',
        'confirmed',
        'client'
      );

      expect(
        (service as any).depositRefundService.forfeitDeposit
      ).toHaveBeenCalledWith('order-1', 'customer_cancel_after_lock', {
        forfeitedByUserId: null,
      });
      expect(
        (service as any).depositRefundService.refundDeposit
      ).toHaveBeenCalledWith('order-1');
    });

    it('skips unpaid deposits', async () => {
      await (service as any).handleDepositOnCancellation(
        { deposit_status: 'pending', deposit_amount: 500 },
        'order-1',
        'confirmed',
        'client'
      );

      expect(
        (service as any).depositRefundService.refundDeposit
      ).not.toHaveBeenCalled();
      expect(
        (service as any).depositRefundService.forfeitDeposit
      ).not.toHaveBeenCalled();
    });
  });

  describe('processOrderPayment pay-after-confirm settlement', () => {
    const paidPickupOrder = {
      id: 'order-123',
      order_number: 'ORD-COOKED-1',
      current_status: 'ready_for_pickup',
      currency: 'XAF',
      client_id: 'client-123',
      fulfillment_method: 'pickup',
      payment_timing: 'pay_at_pickup',
      payment_status: 'paid',
      business: { user_id: 'biz-user-1' },
      client: { user_id: 'client-456' },
    };

    beforeEach(() => {
      (reportMoneyAnomaly as jest.Mock).mockClear();
      jest.spyOn(service as any, 'claimSettlementStage').mockResolvedValue(true);
      jest
        .spyOn(service as any, 'releaseSettlementClaim')
        .mockResolvedValue(undefined);
      jest.spyOn(service, 'updateOrderHold').mockResolvedValue({ id: 'hold-1' });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        client_hold_amount: 5000,
        item_settlement_completed_at: null,
      } as any);
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'client-account-1',
        available_balance: 0,
      });
      accountsService.getAccountBalance = jest.fn().mockResolvedValue({ availableBalance: 0 });
      (
        service as any
      ).commissionsService.distributeItemCommissions = jest
        .fn()
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'releasePaidDepositHoldIfNeeded')
        .mockResolvedValue(undefined);
    });

    it('releases hold then pays when pay_after_merchant_confirm despite pay_at_pickup', async () => {
      hasuraSystemService.executeQuery.mockImplementation(
        async (q: string, vars?: { transactionType?: string }) => {
          if (q.includes('SumOrderHolds')) {
            return {
              account_transactions:
                vars?.transactionType === 'release' ? [] : [{ amount: 5000 }],
            };
          }
          return {
            orders_by_pk: { ...paidPickupOrder, pay_after_merchant_confirm: true },
          };
        }
      );

      await service.processOrderPayment('order-123');

      expect(accountsService.registerTransaction).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          amount: 5000,
          transactionType: 'release',
        })
      );
      expect(accountsService.registerTransaction).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          amount: 5000,
          transactionType: 'payment',
        })
      );
      expect(
        (service as any).releasePaidDepositHoldIfNeeded
      ).not.toHaveBeenCalled();
    });

    it('uses classic pay_at_pickup debit when pay_after_merchant_confirm is false', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: {
          ...paidPickupOrder,
          pay_after_merchant_confirm: false,
        },
      });

      await service.processOrderPayment('order-123');

      expect(
        (service as any).releasePaidDepositHoldIfNeeded
      ).toHaveBeenCalled();
      expect(accountsService.registerTransaction).toHaveBeenCalledTimes(1);
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 5000,
          transactionType: 'payment',
        })
      );
    });

    it('NODE-NESTJS-3G: skips release when withheld is missing and still debits available', async () => {
      hasuraSystemService.executeQuery.mockImplementation(async (q: string) =>
        q.includes('SumOrderHolds')
          ? { account_transactions: [] }
          : {
              orders_by_pk: {
                ...paidPickupOrder,
                pay_after_merchant_confirm: true,
              },
            }
      );
      accountsService.registerTransaction.mockImplementation(async (r: any) =>
        r.transactionType === 'release'
          ? { success: false, error: 'Insufficient funds for this transaction' }
          : { success: true }
      );

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'settled'
      );

      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 5000,
          transactionType: 'payment',
        })
      );
      expect(
        (service as any).commissionsService.distributeItemCommissions
      ).toHaveBeenCalledTimes(1);
      expect(reportMoneyAnomaly).not.toHaveBeenCalledWith(
        expect.anything(),
        'settlement_failed',
        expect.anything(),
        expect.anything()
      );
    });

    it('NODE-NESTJS-3P: skips release when shared withheld was consumed and available covers', async () => {
      hasuraSystemService.executeQuery.mockImplementation(
        async (q: string, vars?: { transactionType?: string }) => {
          if (q.includes('SumOrderHolds')) {
            return vars?.transactionType === 'release'
              ? holdRows([])
              : holdRows([5000]);
          }
          return {
            orders_by_pk: {
              ...paidPickupOrder,
              pay_after_merchant_confirm: true,
            },
          };
        }
      );
      accountsService.getAccountBalance.mockResolvedValue({
        availableBalance: 12000,
        withheldBalance: 4500,
      });
      accountsService.registerTransaction.mockImplementation(async (r: any) =>
        r.transactionType === 'release'
          ? { success: false, error: 'Insufficient funds for this transaction' }
          : { success: true }
      );

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'settled'
      );

      const releases = accountsService.registerTransaction.mock.calls
        .map(([row]) => row)
        .filter((row) => row.transactionType === 'release');
      expect(releases).toHaveLength(1);
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 5000,
          transactionType: 'payment',
        })
      );
    });

    it('keeps the hold locked when withheld is short and available cannot cover', async () => {
      hasuraSystemService.executeQuery.mockImplementation(
        async (q: string, vars?: { transactionType?: string }) => {
          if (q.includes('SumOrderHolds')) {
            return vars?.transactionType === 'release'
              ? holdRows([])
              : holdRows([5000]);
          }
          if (q.includes('SettlementRetryCount')) {
            return { order_holds_by_pk: { settlement_retry_count: 0 } };
          }
          return {
            orders_by_pk: {
              ...paidPickupOrder,
              pay_after_merchant_confirm: true,
            },
          };
        }
      );
      accountsService.getAccountBalance.mockResolvedValue({
        availableBalance: 4000,
        withheldBalance: 2000,
      });
      accountsService.registerTransaction.mockImplementation(async (r: any) =>
        r.transactionType === 'release' && r.amount === 5000
          ? { success: false, error: 'Insufficient funds for this transaction' }
          : { success: true }
      );

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'queued_for_retry'
      );

      expect(accountsService.registerTransaction).not.toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 2000,
          transactionType: 'release',
        })
      );
      expect(accountsService.registerTransaction).not.toHaveBeenCalledWith(
        expect.objectContaining({ transactionType: 'payment' })
      );
    });

    it('releases only the remaining ledger hold when available covers the payment', async () => {
      hasuraSystemService.executeQuery.mockImplementation(
        async (q: string, vars?: { transactionType?: string }) => {
          if (q.includes('SumOrderHolds')) {
            return vars?.transactionType === 'release'
              ? { account_transactions: [] }
              : { account_transactions: [{ amount: 2000 }] };
          }
          return {
            orders_by_pk: {
              ...paidPickupOrder,
              pay_after_merchant_confirm: true,
            },
          };
        }
      );
      accountsService.getAccountBalance.mockResolvedValue({
        availableBalance: 3000,
        withheldBalance: 2000,
      });
      accountsService.registerTransaction.mockImplementation(async (r: any) =>
        r.transactionType === 'release' && r.amount === 5000
          ? { success: false, error: 'Insufficient funds for this transaction' }
          : { success: true }
      );

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'settled'
      );

      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 2000,
          transactionType: 'release',
        })
      );
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 5000,
          transactionType: 'payment',
        })
      );
    });

    it('keeps a short hold locked when available cannot cover the payment', async () => {
      hasuraSystemService.executeQuery.mockImplementation(
        async (q: string, vars?: { transactionType?: string }) => {
          if (q.includes('SumOrderHolds')) {
            return vars?.transactionType === 'release'
              ? { account_transactions: [] }
              : { account_transactions: [{ amount: 2000 }] };
          }
          if (q.includes('SettlementRetryCount')) {
            return { order_holds_by_pk: { settlement_retry_count: 0 } };
          }
          return {
            orders_by_pk: {
              ...paidPickupOrder,
              pay_after_merchant_confirm: true,
            },
          };
        }
      );
      accountsService.getAccountBalance.mockResolvedValue({
        availableBalance: 0,
        withheldBalance: 2000,
      });
      accountsService.registerTransaction.mockImplementation(async (r: any) =>
        r.transactionType === 'release'
          ? { success: false, error: 'Insufficient funds for this transaction' }
          : { success: true }
      );

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'queued_for_retry'
      );

      expect(accountsService.registerTransaction).not.toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 2000,
          transactionType: 'release',
        })
      );
      expect(accountsService.registerTransaction).not.toHaveBeenCalledWith(
        expect.objectContaining({ transactionType: 'payment' })
      );
      expect(
        (service as any).commissionsService.distributeItemCommissions
      ).not.toHaveBeenCalled();
    });

    function payAfterOrder() {
      return {
        orders_by_pk: {
          ...paidPickupOrder,
          pay_after_merchant_confirm: true,
        },
      };
    }

    function holdRows(amounts: number[]) {
      return { account_transactions: amounts.map((amount) => ({ amount })) };
    }

    it('releases the net hold after earlier releases, not the gross hold', async () => {
      hasuraSystemService.executeQuery.mockImplementation(
        async (q: string, vars?: { transactionType?: string }) => {
          if (q.includes('SumOrderHolds')) {
            return vars?.transactionType === 'release'
              ? holdRows([3200])
              : holdRows([5000]);
          }
          return payAfterOrder();
        }
      );
      accountsService.getAccountBalance.mockResolvedValue({
        availableBalance: 3200,
        withheldBalance: 1800,
      });
      accountsService.registerTransaction.mockImplementation(async (r: any) =>
        r.transactionType === 'release' && r.amount === 5000
          ? { success: false, error: 'Insufficient funds for this transaction' }
          : { success: true }
      );

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'settled'
      );

      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 1800,
          transactionType: 'release',
          idempotencyKey: 'settle:item:release:order-123',
          accountId: 'client-account-1',
        })
      );
    });

    it('does not release more than the bookkeeping amount when the ledger hold is larger', async () => {
      hasuraSystemService.executeQuery.mockImplementation(
        async (q: string, vars?: { transactionType?: string }) => {
          if (!q.includes('SumOrderHolds')) return payAfterOrder();
          return vars?.transactionType === 'release' ? holdRows([]) : holdRows([9000]);
        }
      );
      accountsService.getAccountBalance.mockResolvedValue({
        availableBalance: 0,
        withheldBalance: 9000,
      });
      let releaseAttempts = 0;
      accountsService.registerTransaction.mockImplementation(async (r: any) => {
        if (r.transactionType !== 'release') return { success: true };
        releaseAttempts += 1;
        return releaseAttempts === 1
          ? { success: false, error: 'insufficient funds' }
          : { success: true };
      });

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'settled'
      );

      const releases = accountsService.registerTransaction.mock.calls
        .map(([row]) => row)
        .filter((row) => row.transactionType === 'release');
      expect(releases.map((row) => row.amount)).toEqual([5000, 5000]);
    });

    it('does not attempt any release when holds and releases already net to zero (QA B2)', async () => {
      hasuraSystemService.executeQuery.mockImplementation(async (q: string) =>
        q.includes('SumOrderHolds') ? holdRows([5000]) : payAfterOrder()
      );
      accountsService.registerTransaction.mockImplementation(async (r: any) =>
        r.transactionType === 'release'
          ? { success: false, error: 'Insufficient funds for this transaction' }
          : { success: true }
      );

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'settled'
      );

      const releases = accountsService.registerTransaction.mock.calls.filter(
        ([row]) => row.transactionType === 'release'
      );
      expect(releases).toHaveLength(0);
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 5000,
          transactionType: 'payment',
        })
      );
    });

    it('queues a retry when a real remaining hold still cannot be released', async () => {
      hasuraSystemService.executeQuery.mockImplementation(
        async (q: string, vars?: { transactionType?: string }) => {
          if (q.includes('SettlementRetryCount')) {
            return { order_holds_by_pk: { settlement_retry_count: 0 } };
          }
          if (q.includes('SumOrderHolds')) {
            return vars?.transactionType === 'release'
              ? holdRows([])
              : holdRows([2000]);
          }
          return payAfterOrder();
        }
      );
      accountsService.getAccountBalance.mockResolvedValue({
        availableBalance: 3000,
        withheldBalance: 2000,
      });
      accountsService.registerTransaction.mockImplementation(async (r: any) =>
        r.transactionType === 'release'
          ? { success: false, error: 'Insufficient funds for this transaction' }
          : { success: true }
      );

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'queued_for_retry'
      );

      // QA B2: a short hold (2000 < 5000) never tries the full 5000 first; the only
      // attempt is the order's own net hold.
      const moves = accountsService.registerTransaction.mock.calls.map(
        ([row]) => [row.transactionType, row.amount]
      );
      expect(moves).toEqual([['release', 2000]]);
      expect(
        (service as any).commissionsService.distributeItemCommissions
      ).not.toHaveBeenCalled();
    });

    it('does not treat a ledger lookup failure as an unheld release', async () => {
      hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
        if (q.includes('SumOrderHolds')) throw new Error('hasura timeout');
        if (q.includes('SettlementRetryCount')) {
          return { order_holds_by_pk: { settlement_retry_count: 0 } };
        }
        return payAfterOrder();
      });
      accountsService.registerTransaction.mockImplementation(async (r: any) =>
        r.transactionType === 'release'
          ? { success: false, error: 'Insufficient funds for this transaction' }
          : { success: true }
      );

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'queued_for_retry'
      );
      expect(accountsService.registerTransaction).not.toHaveBeenCalledWith(
        expect.objectContaining({ transactionType: 'payment' })
      );
    });

    it('does not fall back to the short-hold path when the release failed for another reason', async () => {
      hasuraSystemService.executeQuery.mockImplementation(
        async (q: string, vars?: { transactionType?: string }) => {
          if (q.includes('SettlementRetryCount')) {
            return { order_holds_by_pk: { settlement_retry_count: 0 } };
          }
          if (q.includes('SumOrderHolds')) {
            return vars?.transactionType === 'release' ? holdRows([]) : holdRows([5000]);
          }
          return payAfterOrder();
        }
      );
      accountsService.registerTransaction.mockResolvedValue({
        success: false,
        error: 'Account is frozen',
      });

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'queued_for_retry'
      );

      expect(accountsService.getAccountBalance).not.toHaveBeenCalled();
      expect(accountsService.registerTransaction).toHaveBeenCalledTimes(1);
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ transactionType: 'release', amount: 5000 })
      );
    });

    it('NODE-NESTJS-3G: delivery settlement skips a missing client hold and still debits the fee', async () => {
      const deliveryOrder = {
        ...paidPickupOrder,
        current_status: 'out_for_delivery',
        fulfillment_method: 'delivery',
        payment_timing: 'pay_at_delivery',
        pay_after_merchant_confirm: true,
      };
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        client_hold_amount: 0,
        delivery_fees: 1500,
        agent_hold_amount: 0,
        item_settlement_completed_at: '2026-01-01T00:00:00Z',
        delivery_settlement_completed_at: null,
      } as any);
      (service as any).commissionsService.distributeDeliveryCommissions = jest
        .fn()
        .mockResolvedValue(undefined);
      hasuraSystemService.executeQuery.mockImplementation(async (q: string) =>
        q.includes('SumOrderHolds')
          ? holdRows([])
          : { orders_by_pk: deliveryOrder }
      );
      accountsService.registerTransaction.mockImplementation(async (r: any) =>
        r.transactionType === 'release'
          ? { success: false, error: 'Insufficient funds for this transaction' }
          : { success: true }
      );

      await expect(
        service.processOrderDeliveryPayment('order-123')
      ).resolves.toBe('settled');

      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 1500,
          transactionType: 'payment',
          idempotencyKey: 'settle:delivery:client-payment:order-123',
        })
      );
      expect(
        (service as any).commissionsService.distributeDeliveryCommissions
      ).toHaveBeenCalledTimes(1);
    });
  });

  describe('settlement failure completes the order and queues a retry', () => {
    const baseOrder = {
      id: 'order-123',
      order_number: 'ORD-1',
      currency: 'XAF',
      client_id: 'client-123',
      payment_timing: 'pay_now',
      fulfillment_method: 'delivery',
      business: { user_id: 'biz-user-1' },
      client: { user_id: 'client-456' },
      assigned_agent: { user_id: 'agent-user-1' },
    };
    let updateHold: jest.SpyInstance;
    beforeEach(() => (reportMoneyAnomaly as jest.Mock).mockClear());
    const retryQueueWrites = () =>
      updateHold.mock.calls.filter(
        ([, updates]) => 'settlement_failed_stage' in (updates as object)
      );
    let distributeItem: jest.Mock;
    let distributeDelivery: jest.Mock;

    beforeEach(() => {
      jest.spyOn(service as any, 'claimSettlementStage').mockResolvedValue(true);
      jest
        .spyOn(service as any, 'releaseSettlementClaim')
        .mockResolvedValue(undefined);
      updateHold = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' });
      hasuraSystemService.getAccount.mockResolvedValue({ id: 'acct-1' });
      hasuraSystemService.executeQuery.mockReset();
      distributeItem = jest.fn().mockResolvedValue(undefined);
      distributeDelivery = jest.fn().mockResolvedValue(undefined);
      (service as any).commissionsService.distributeItemCommissions =
        distributeItem;
      (service as any).commissionsService.distributeDeliveryCommissions =
        distributeDelivery;
    });

    const flagWrites = (field: string) =>
      updateHold.mock.calls.filter(([, updates]) => field in (updates as object));

    it('item settlement: failed distribution queues a retry, does not throw and does not stamp the flag', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        client_hold_amount: 5000,
        item_settlement_completed_at: null,
      } as any);
      hasuraSystemService.executeQuery.mockImplementation(async (q: string) =>
        q.includes('SettlementRetryCount')
          ? { order_holds_by_pk: { settlement_retry_count: 0 } }
          : { orders_by_pk: { ...baseOrder, current_status: 'assigned_to_agent' } }
      );
      distributeItem.mockRejectedValue(new Error('HQ user not found'));

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'queued_for_retry'
      );

      expect(flagWrites('item_settlement_completed_at')).toHaveLength(0);
      const queued = retryQueueWrites();
      expect(queued).toHaveLength(1);
      expect(queued[0][1]).toEqual(
        expect.objectContaining({
          settlement_failed_stage: 'item',
          settlement_last_error: 'HQ user not found',
          settlement_retry_count: 1,
          settlement_next_retry_at: expect.any(String),
        })
      );
      expect(reportMoneyAnomaly).toHaveBeenCalledWith(
        expect.anything(),
        'settlement_failed',
        expect.stringContaining('stage=item'),
        expect.anything()
      );
      // client movements already happened, so the hold is zeroed to keep retries safe
      expect(updateHold).toHaveBeenCalledWith('hold-1', { client_hold_amount: 0 });
    });

    it('item settlement: stamps the flag only after distribution succeeds', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        client_hold_amount: 5000,
        item_settlement_completed_at: null,
      } as any);
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...baseOrder, current_status: 'assigned_to_agent' },
      });

      await service.processOrderPayment('order-123');

      const flagCalls = flagWrites('item_settlement_completed_at');
      expect(flagCalls).toHaveLength(1);
      expect(distributeItem).toHaveBeenCalledTimes(1);
    });

    it('item settlement retry: does not touch the client again once the hold is zeroed', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        client_hold_amount: 0,
        item_settlement_completed_at: null,
      } as any);
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...baseOrder, current_status: 'picked_up' },
      });
      accountsService.registerTransaction.mockClear();

      await service.processOrderPayment('order-123');

      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
      expect(distributeItem).toHaveBeenCalledTimes(1);
      expect(flagWrites('item_settlement_completed_at')).toHaveLength(1);
    });

    it('delivery settlement: failed distribution queues a retry, does not throw and does not stamp the flag', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        delivery_fees: 1000,
        agent_hold_amount: 4000,
        item_settlement_completed_at: '2026-01-01T00:00:00Z',
        delivery_settlement_completed_at: null,
      } as any);
      hasuraSystemService.executeQuery.mockImplementation(async (q: string) =>
        q.includes('SettlementRetryCount')
          ? { order_holds_by_pk: { settlement_retry_count: 2 } }
          : { orders_by_pk: { ...baseOrder, current_status: 'out_for_delivery' } }
      );
      distributeDelivery.mockRejectedValue(new Error('boom'));

      await expect(
        service.processOrderDeliveryPayment('order-123')
      ).resolves.toBe('queued_for_retry');
      expect(retryQueueWrites()[0][1]).toEqual(
        expect.objectContaining({
          settlement_failed_stage: 'delivery',
          settlement_retry_count: 3,
        })
      );

      expect(flagWrites('delivery_settlement_completed_at')).toHaveLength(0);
      expect(updateHold).toHaveBeenCalledWith('hold-1', {
        agent_hold_amount: 0,
        delivery_fees: 0,
      });
    });

    it('queue write failure: rethrows the original error (fail loud, never lose an unpaid settlement)', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        client_hold_amount: 0,
        item_settlement_completed_at: null,
      } as any);
      hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
        if (q.includes('SettlementRetryCount')) throw new Error('hasura down');
        return { orders_by_pk: { ...baseOrder, current_status: 'picked_up' } };
      });
      distributeItem.mockRejectedValue(new Error('HQ user not found'));

      await expect(service.processOrderPayment('order-123')).rejects.toThrow(
        'HQ user not found'
      );
      expect(flagWrites('item_settlement_completed_at')).toHaveLength(0);
      expect(reportMoneyAnomaly).toHaveBeenCalledWith(
        expect.anything(),
        'settlement_retry_queue_failed',
        expect.any(String),
        expect.anything()
      );
    });

    it('queued retry keeps a 24h cooldown after the max attempts so a later fix can settle', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-10-04T00:00:00Z'));
      try {
        jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
          id: 'hold-1',
          client_hold_amount: 0,
          item_settlement_completed_at: null,
        } as any);
        hasuraSystemService.executeQuery.mockImplementation(async (q: string) =>
          q.includes('SettlementRetryCount')
            ? { order_holds_by_pk: { settlement_retry_count: 7 } }
            : { orders_by_pk: { ...baseOrder, current_status: 'complete' } }
        );
        distributeItem.mockRejectedValue(new Error('still broken'));

        await expect(
          service.processOrderPayment('order-123', { isRetry: true })
        ).resolves.toBe('queued_for_retry');
        expect(retryQueueWrites()[0][1]).toEqual(
          expect.objectContaining({
            settlement_retry_count: 8,
            settlement_next_retry_at: '2026-10-05T00:00:00.000Z',
          })
        );
        expect(reportMoneyAnomaly).toHaveBeenCalledWith(
          expect.anything(),
          'settlement_retry_exhausted',
          expect.stringContaining('24h cooldown'),
          expect.anything()
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not re-alert exhaustion on a later cooldown retry', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        client_hold_amount: 0,
        item_settlement_completed_at: null,
      } as any);
      hasuraSystemService.executeQuery.mockImplementation(async (q: string) =>
        q.includes('SettlementRetryCount')
          ? { order_holds_by_pk: { settlement_retry_count: 8 } }
          : { orders_by_pk: { ...baseOrder, current_status: 'complete' } }
      );
      distributeItem.mockRejectedValue(new Error('still broken'));

      await expect(
        service.processOrderPayment('order-123', { isRetry: true })
      ).resolves.toBe('queued_for_retry');
      expect(retryQueueWrites()[0][1]).toEqual(
        expect.objectContaining({
          settlement_retry_count: 9,
          settlement_next_retry_at: expect.any(String),
        })
      );
      expect(reportMoneyAnomaly).not.toHaveBeenCalledWith(
        expect.anything(),
        'settlement_retry_exhausted',
        expect.any(String),
        expect.anything()
      );
      expect(reportMoneyAnomaly).not.toHaveBeenCalledWith(
        expect.anything(),
        'settlement_failed',
        expect.any(String),
        expect.anything()
      );
    });

    it('delivery settlement is deferred (not blocked) while the item stage is queued for retry', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        delivery_fees: 1000,
        agent_hold_amount: 4000,
        item_settlement_completed_at: null,
        delivery_settlement_completed_at: null,
      } as any);
      hasuraSystemService.executeQuery.mockImplementation(async (q: string) =>
        q.includes('SettlementQueued')
          ? { order_holds_by_pk: { settlement_failed_stage: 'item' } }
          : { orders_by_pk: { ...baseOrder, current_status: 'out_for_delivery' } }
      );

      await expect(
        service.processOrderDeliveryPayment('order-123')
      ).resolves.toBe('queued_for_retry');
      expect(distributeDelivery).not.toHaveBeenCalled();
      expect(updateHold).not.toHaveBeenCalled();
    });

    it('delivery settlement still throws when item settlement is missing and nothing is queued', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        item_settlement_completed_at: null,
        delivery_settlement_completed_at: null,
      } as any);
      hasuraSystemService.executeQuery.mockImplementation(async (q: string) =>
        q.includes('SettlementQueued')
          ? { order_holds_by_pk: { settlement_failed_stage: null } }
          : { orders_by_pk: { ...baseOrder, current_status: 'out_for_delivery' } }
      );
      await expect(
        service.processOrderDeliveryPayment('order-123')
      ).rejects.toThrow('Item settlement must complete');
    });

    it('retry still checks the order status: a completed order settles, a non-retry in a bad status throws', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        client_hold_amount: 0,
        item_settlement_completed_at: null,
      } as any);
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...baseOrder, current_status: 'complete' },
      });
      await expect(
        service.processOrderPayment('order-123', { isRetry: true })
      ).resolves.toBe('settled');
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...baseOrder, current_status: 'cancelled' },
      });
      await expect(service.processOrderPayment('order-123')).rejects.toThrow(
        'Item settlement requires'
      );
    });

    it('delivery settlement: stamps the flag after successful distribution', async () => {
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue({
        id: 'hold-1',
        delivery_fees: 1000,
        agent_hold_amount: 4000,
        item_settlement_completed_at: '2026-01-01T00:00:00Z',
        delivery_settlement_completed_at: null,
      } as any);
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...baseOrder, current_status: 'out_for_delivery' },
      });

      await service.processOrderDeliveryPayment('order-123');

      expect(distributeDelivery).toHaveBeenCalledTimes(1);
      expect(flagWrites('delivery_settlement_completed_at')).toHaveLength(1);
    });
  });

  describe('settlement concurrency, idempotency and retry gate (UAT S-4 / S-5)', () => {
    const order = {
      id: 'order-123',
      order_number: 'ORD-1',
      currency: 'XAF',
      client_id: 'client-123',
      payment_timing: 'pay_now',
      fulfillment_method: 'delivery',
      current_status: 'picked_up',
      business: { user_id: 'biz-user-1' },
      client: { user_id: 'client-456' },
      assigned_agent: { user_id: 'agent-user-1' },
    };
    const itemHold = (over = {}) => ({
      id: 'hold-1',
      client_hold_amount: 5000,
      delivery_fees: 1000,
      agent_hold_amount: 4000,
      item_settlement_completed_at: null,
      delivery_settlement_completed_at: null,
      ...over,
    });
    let updateHold: jest.SpyInstance;
    let distributeItem: jest.Mock;
    let distributeDelivery: jest.Mock;

    beforeEach(() => {
      (reportMoneyAnomaly as jest.Mock).mockClear();
      updateHold = jest
        .spyOn(service, 'updateOrderHold')
        .mockResolvedValue({ id: 'hold-1' });
      hasuraSystemService.getAccount.mockResolvedValue({ id: 'acct-1' });
      hasuraSystemService.executeQuery.mockReset();
      hasuraSystemService.executeQuery.mockImplementation(
        async (q: string, vars?: { transactionType?: string }) => {
          if (q.includes('SettlementRetryCount')) {
            return { order_holds_by_pk: { settlement_retry_count: 0 } };
          }
          if (q.includes('SumOrderHolds')) {
            // client ledger hold for items + delivery fee (5000 + 1000)
            return {
              account_transactions:
                vars?.transactionType === 'release' ? [] : [{ amount: 6000 }],
            };
          }
          return { orders_by_pk: order };
        }
      );
      hasuraSystemService.executeMutation.mockReset();
      accountsService.registerTransaction.mockReset();
      accountsService.registerTransaction.mockResolvedValue({ success: true });
      distributeItem = jest.fn().mockResolvedValue(undefined);
      distributeDelivery = jest.fn().mockResolvedValue(undefined);
      (service as any).commissionsService.distributeItemCommissions =
        distributeItem;
      (service as any).commissionsService.distributeDeliveryCommissions =
        distributeDelivery;
    });

    /** In-memory compare-and-set: only the first claim of a stage wins. */
    function fakeClaimMutation() {
      const claimed = new Set<string>();
      hasuraSystemService.executeMutation.mockImplementation(
        async (q: string) => {
          if (q.includes('ClaimSettlementStage')) {
            const stage = q.includes('item_settlement_claimed_at')
              ? 'item'
              : 'delivery';
            if (claimed.has(stage)) {
              return { update_order_holds: { affected_rows: 0 } };
            }
            claimed.add(stage);
            return { update_order_holds: { affected_rows: 1 } };
          }
          if (q.includes('ReleaseSettlementClaim')) {
            claimed.clear();
          }
          return {};
        }
      );
    }

    it('S-4: two concurrent item settlements move the client and pay the merchant exactly once', async () => {
      fakeClaimMutation();
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue(itemHold() as any);

      const results = await Promise.all([
        service.processOrderPayment('order-123'),
        service.processOrderPayment('order-123'),
      ]);

      expect([...results].sort()).toEqual(['in_progress', 'settled']);
      // release + payment, once (not 4 calls)
      expect(accountsService.registerTransaction).toHaveBeenCalledTimes(2);
      expect(distributeItem).toHaveBeenCalledTimes(1);
    });

    it('S-4: the loser of the claim never touches the ledger or commissions', async () => {
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_order_holds: { affected_rows: 0 },
      });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue(itemHold() as any);

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'in_progress'
      );
      await expect(
        service.processOrderDeliveryPayment('order-123')
      ).rejects.toThrow('Item settlement must complete');

      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
      expect(distributeItem).not.toHaveBeenCalled();
      expect(updateHold).not.toHaveBeenCalled();
    });

    it('S-4: claim is a CAS on "not completed and no live lease"', async () => {
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_order_holds: { affected_rows: 1 },
      });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue(itemHold() as any);

      await service.processOrderPayment('order-123');

      const [query, vars] = hasuraSystemService.executeMutation.mock.calls.find(
        ([q]) => String(q).includes('ClaimSettlementStage')
      ) as [string, any];
      expect(query).toContain('item_settlement_completed_at: { _is_null: true }');
      expect(query).toContain('item_settlement_claimed_at: { _is_null: true }');
      expect(query).toContain('item_settlement_claimed_at: { _lt: $staleBefore }');
      expect(new Date(vars.staleBefore).getTime()).toBeLessThan(
        new Date(vars.now).getTime()
      );
    });

    it('S-4: every client ledger move carries a once-only idempotency key', async () => {
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_order_holds: { affected_rows: 1 },
      });
      const hold = itemHold();
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue(hold as any);

      await service.processOrderPayment('order-123');
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          transactionType: 'release',
          idempotencyKey: 'settle:item:release:order-123',
        })
      );
      expect(accountsService.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          transactionType: 'payment',
          idempotencyKey: 'settle:item:payment:order-123',
        })
      );

      accountsService.registerTransaction.mockClear();
      jest
        .spyOn(service, 'getOrCreateOrderHold')
        .mockResolvedValue(
          itemHold({ item_settlement_completed_at: '2026-01-01T00:00:00Z' }) as any
        );
      hasuraSystemService.executeQuery.mockImplementation(
        async (q: string, vars?: { transactionType?: string }) =>
          q.includes('SumOrderHolds')
            ? {
                // item stage already released 5000 of the 6000 hold
                account_transactions: [
                  { amount: vars?.transactionType === 'release' ? 5000 : 6000 },
                ],
              }
            : { orders_by_pk: { ...order, current_status: 'out_for_delivery' } }
      );
      await service.processOrderDeliveryPayment('order-123');
      const keys = accountsService.registerTransaction.mock.calls.map(
        ([r]: [any]) => r.idempotencyKey
      );
      // The agent leg goes through release_agent_order_hold (key derived under its lock).
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('ReleaseAgentOrderHold'),
        expect.objectContaining({ orderId: 'order-123' })
      );
      expect(keys).toEqual([
        'settle:delivery:client-release:order-123',
        'settle:delivery:client-payment:order-123',
      ]);
    });

    it('S-4: replaying after a crash (ledger rows already exist) still completes without a second move', async () => {
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_order_holds: { affected_rows: 1 },
      });
      accountsService.registerTransaction.mockResolvedValue({
        success: true,
        alreadyExists: true,
      });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue(itemHold() as any);

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'settled'
      );
      expect(distributeItem).toHaveBeenCalledTimes(1);
    });

    it('S-4: a failed client ledger move never pays the merchant; it queues a retry and frees the claim', async () => {
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_order_holds: { affected_rows: 1 },
      });
      jest.spyOn(service, 'getOrCreateOrderHold').mockResolvedValue(itemHold() as any);
      accountsService.registerTransaction.mockImplementation(
        async (r: any) =>
          r.transactionType === 'payment'
            ? { success: false, error: 'Insufficient funds for this transaction' }
            : { success: true }
      );

      await expect(service.processOrderPayment('order-123')).resolves.toBe(
        'queued_for_retry'
      );

      expect(distributeItem).not.toHaveBeenCalled();
      expect(updateHold).not.toHaveBeenCalledWith('hold-1', {
        client_hold_amount: 0,
      });
      expect(
        updateHold.mock.calls.some(
          ([, u]) => 'item_settlement_completed_at' in (u as object)
        )
      ).toBe(false);
      expect(reportMoneyAnomaly).toHaveBeenCalledWith(
        expect.anything(),
        'settlement_failed',
        expect.stringContaining('item payment failed'),
        expect.anything()
      );
      expect(
        hasuraSystemService.executeMutation.mock.calls.some(([q]) =>
          String(q).includes('ReleaseSettlementClaim')
        )
      ).toBe(true);
    });

    it('S-4: delivery stage is leased too (loser does nothing)', async () => {
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_order_holds: { affected_rows: 0 },
      });
      jest
        .spyOn(service, 'getOrCreateOrderHold')
        .mockResolvedValue(
          itemHold({ item_settlement_completed_at: '2026-01-01T00:00:00Z' }) as any
        );
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...order, current_status: 'out_for_delivery' },
      });

      await expect(
        service.processOrderDeliveryPayment('order-123')
      ).resolves.toBe('in_progress');
      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
      expect(distributeDelivery).not.toHaveBeenCalled();
    });

    it.each(['cancelled', 'failed', 'refunded', 'refund_approved_full', 'pending'])(
      'S-5: item retry on a %s order pays nobody, clears the retry row and alerts',
      async (status) => {
        hasuraSystemService.executeMutation.mockResolvedValue({
          update_order_holds: { affected_rows: 1 },
        });
        jest
          .spyOn(service, 'getOrCreateOrderHold')
          .mockResolvedValue(itemHold() as any);
        hasuraSystemService.executeQuery.mockResolvedValue({
          orders_by_pk: { ...order, current_status: status },
        });

        await expect(
          service.processOrderPayment('order-123', { isRetry: true })
        ).resolves.toBe('not_settleable');

        expect(accountsService.registerTransaction).not.toHaveBeenCalled();
        expect(distributeItem).not.toHaveBeenCalled();
        expect(updateHold).toHaveBeenCalledWith(
          'hold-1',
          expect.objectContaining({
            settlement_failed_stage: null,
            settlement_next_retry_at: null,
          })
        );
        expect(
          updateHold.mock.calls.some(
            ([, u]) => 'item_settlement_completed_at' in (u as object)
          )
        ).toBe(false);
        expect(reportMoneyAnomaly).toHaveBeenCalledWith(
          expect.anything(),
          'settlement_retry_dropped_unsettleable_order',
          expect.stringContaining(`status=${status}`),
          expect.anything()
        );
      }
    );

    it('S-5: delivery retry on a cancelled order pays nobody either', async () => {
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_order_holds: { affected_rows: 1 },
      });
      jest
        .spyOn(service, 'getOrCreateOrderHold')
        .mockResolvedValue(
          itemHold({ item_settlement_completed_at: '2026-01-01T00:00:00Z' }) as any
        );
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...order, current_status: 'cancelled' },
      });

      await expect(
        service.processOrderDeliveryPayment('order-123', { isRetry: true })
      ).resolves.toBe('not_settleable');
      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
      expect(distributeDelivery).not.toHaveBeenCalled();
    });

    it.each(['complete', 'delivered', 'out_for_delivery'])(
      'S-5: a legitimate retry on a %s order still settles',
      async (status) => {
        hasuraSystemService.executeMutation.mockResolvedValue({
          update_order_holds: { affected_rows: 1 },
        });
        jest
          .spyOn(service, 'getOrCreateOrderHold')
          .mockResolvedValue(itemHold({ client_hold_amount: 0 }) as any);
        hasuraSystemService.executeQuery.mockResolvedValue({
          orders_by_pk: { ...order, current_status: status },
        });

        await expect(
          service.processOrderPayment('order-123', { isRetry: true })
        ).resolves.toBe('settled');
        expect(distributeItem).toHaveBeenCalledTimes(1);
      }
    );
  });

  describe('initiateCookedFoodFullPaymentAfterConfirm phone', () => {
    const payAfterOrder = {
      id: 'order-123',
      order_number: 'ORD-COOKED-1',
      current_status: 'confirmed',
      payment_status: 'pending',
      pay_after_merchant_confirm: true,
      total_amount: 4500,
      currency: 'XAF',
      payer_phone: '+237699111111',
      client: {
        user_id: 'client-456',
        user: {
          phone_number: '+237670000000',
          email: 'client@example.com',
        },
      },
      business_location: { address: { country: 'CM' } },
    };

    beforeEach(() => {
      (service as any).cookedFoodPickupFlow = {
        isPayAfterMerchantConfirm: jest.fn().mockReturnValue(true),
      };
      (service as any).mobilePaymentsService = {
        getProviderForCountry: jest.fn().mockReturnValue('mypvit'),
        initiatePayment: jest.fn().mockResolvedValue({
          success: true,
          transactionId: 'momo-tx-1',
          message: 'Payment initiated',
        }),
        validatePaymentRequest: jest.fn().mockResolvedValue(null),
      };
      (service as any).mobilePaymentsDatabaseService = {
        getPendingOrderPaymentTransactionByOrderNumber: jest
          .fn()
          .mockResolvedValue(null),
        createTransaction: jest.fn().mockResolvedValue({
          id: 'db-tx-1',
          reference: 'REF-1',
          status: 'pending',
        }),
        updateTransaction: jest.fn().mockResolvedValue(undefined),
      };
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-1',
        available_balance: 0,
      });
      jest
        .spyOn(service as any, 'resetOrderPaymentFailure')
        .mockResolvedValue(undefined);
    });

    it('charges the checkout payer_phone instead of the profile phone', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: payAfterOrder,
      });

      await (service as any).initiateCookedFoodFullPaymentAfterConfirm(
        'order-123'
      );

      expect(
        (service as any).mobilePaymentsDatabaseService.createTransaction
      ).toHaveBeenCalledWith(
        expect.objectContaining({ customer_phone: '+237699111111' })
      );
      expect(
        (service as any).mobilePaymentsService.initiatePayment
      ).toHaveBeenCalledWith(
        expect.objectContaining({ customerPhone: '+237699111111' }),
        expect.any(String),
        'client-456'
      );
    });

    it('falls back to the profile phone when payer_phone is missing', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: { ...payAfterOrder, payer_phone: null },
      });

      await (service as any).initiateCookedFoodFullPaymentAfterConfirm(
        'order-123'
      );

      expect(
        (service as any).mobilePaymentsService.initiatePayment
      ).toHaveBeenCalledWith(
        expect.objectContaining({ customerPhone: '+237670000000' }),
        expect.any(String),
        'client-456'
      );
    });

    it('settles from wallet when available balance covers the total', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: payAfterOrder,
      });
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-1',
        available_balance: 10000,
      });
      const settleSteps: string[] = [];
      jest
        .spyOn(service as any, 'finalizeCookedFoodPayAfterConfirm')
        .mockImplementation(async () => {
          settleSteps.push('finalize');
        });
      hasuraSystemService.executeMutation.mockImplementation(async (q: string) => {
        if (String(q).includes('MarkOrderPaidFromWallet')) {
          settleSteps.push('mark-wallet');
        }
        return {};
      });

      const result = await (service as any).initiateCookedFoodFullPaymentAfterConfirm(
        'order-123'
      );

      expect(result).toBe('wallet');
      expect(settleSteps).toEqual(['finalize', 'mark-wallet']);
      expect(
        (service as any).mobilePaymentsService.initiatePayment
      ).not.toHaveBeenCalled();
    });

    it('does not stamp wallet source when the hold fails', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: payAfterOrder,
      });
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-1',
        available_balance: 10000,
      });
      jest
        .spyOn(service as any, 'finalizeCookedFoodPayAfterConfirm')
        .mockRejectedValue(new Error('hold failed'));
      hasuraSystemService.executeMutation.mockResolvedValue({});

      await expect(
        (service as any).initiateCookedFoodFullPaymentAfterConfirm('order-123')
      ).rejects.toThrow('hold failed');

      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalledWith(
        expect.stringContaining('MarkOrderPaidFromWallet'),
        expect.anything()
      );
      expect(
        (service as any).mobilePaymentsService.initiatePayment
      ).not.toHaveBeenCalled();
    });

    it('requests MoMo when wallet balance is insufficient', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: payAfterOrder,
      });
      hasuraSystemService.getAccount.mockResolvedValue({
        id: 'account-1',
        available_balance: 100,
      });

      const result = await (service as any).initiateCookedFoodFullPaymentAfterConfirm(
        'order-123'
      );

      expect(result).toBe('momo');
      expect(
        (service as any).mobilePaymentsService.initiatePayment
      ).toHaveBeenCalled();
    });
  });

  describe('getOrderById agent view amount_due', () => {
    const padOrderRow = {
      id: 'order-pad-1',
      order_number: '60093851',
      business_id: 'business-123',
      client_id: 'client-123',
      assigned_agent_id: 'agent-123',
      current_status: 'out_for_delivery',
      payment_timing: 'pay_at_delivery',
      fulfillment_method: 'delivery',
      currency: 'XAF',
      subtotal: 800,
      total_amount: 1300,
      base_delivery_fee: 500,
      per_km_delivery_fee: 0,
      deposit_amount: 200,
      deposit_status: 'paid',
      order_items: [],
    };

    beforeEach(() => {
      hasuraUserService.getUser.mockResolvedValue(mockAgentUser);
      jest.spyOn(service as any, 'getOrderDetails').mockResolvedValue({
        ...padOrderRow,
        client: { user_id: 'client-456' },
      });
      jest
        .spyOn(service as any, 'getAgentInfo')
        .mockResolvedValue({ isAgent: true, isVerified: true });
      agentHoldService.getHoldPercentageForAgent.mockResolvedValue(0);
      // Behave like Hasura: only return the columns the query selects.
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        const row: Record<string, unknown> = { ...padOrderRow };
        if (!/\btotal_amount\b/.test(query)) delete row.total_amount;
        return { orders_by_pk: row };
      });
    });

    it('returns the remainder to collect (total - deposit) without exposing total_amount', async () => {
      const result: any = await service.getOrderById('order-pad-1');

      expect(result.access_reason).toBe('assigned_agent');
      expect(result.amount_due).toBe(1100);
      expect(result.total_amount).toBeUndefined();
      expect(result.subtotal).toBeUndefined();
    });

    it("#664: exposes assignment_source and dedicated_release_until so the agent app can show the release button", async () => {
      const until = '2026-10-27T22:00:00.000Z';
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        const row: Record<string, unknown> = { ...padOrderRow };
        if (/\bdedicated_release_until\b/.test(query)) {
          row.assignment_source = 'dedicated_auto';
          row.dedicated_release_until = until;
        }
        return { orders_by_pk: row };
      });

      const result: any = await service.getOrderById('order-pad-1');

      expect(result.assignment_source).toBe('dedicated_auto');
      expect(result.dedicated_release_until).toBe(until);
    });
  });

  describe('buyer-safe status history (client persona)', () => {
    const staffHistory = [
      {
        id: 'h1',
        order_id: 'order-sh-1',
        status: 'cancelled',
        previous_status: 'confirmed',
        notes: 'QA ready-reminder teardown',
        changed_by_type: 'business',
        changed_by_user_id: 'user-123',
        created_at: '2026-12-08T10:00:00Z',
        changed_by_user: {
          id: 'user-123',
          first_name: 'Samuel',
          last_name: 'Besong',
          email: 'staff@example.com',
        },
      },
    ];
    const orderRow = {
      id: 'order-sh-1',
      order_number: '60000001',
      business_id: 'business-123',
      client_id: 'client-123',
      assigned_agent_id: null,
      current_status: 'cancelled',
      currency: 'XAF',
      order_items: [],
      order_status_history: staffHistory,
    };

    it('getOrderById strips staff notes and names for the client', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      jest.spyOn(service as any, 'getOrderDetails').mockResolvedValue({
        ...orderRow,
        client: { user_id: 'client-456' },
      });
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: orderRow,
      });

      const result: any = await service.getOrderById('order-sh-1');

      expect(result.order_status_history).toHaveLength(1);
      expect(result.order_status_history[0].status).toBe('cancelled');
      const json = JSON.stringify(result.order_status_history);
      expect(json).not.toContain('Samuel');
      expect(json).not.toContain('staff@example.com');
      expect(json).not.toContain('QA ready-reminder');
    });

    it('getOrderById keeps the full history for the business', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      jest.spyOn(service as any, 'getOrderDetails').mockResolvedValue({
        ...orderRow,
        client: { user_id: 'client-456' },
      });
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_by_pk: orderRow,
      });

      const result: any = await service.getOrderById('order-sh-1');

      expect(result.order_status_history[0].notes).toBe(
        'QA ready-reminder teardown'
      );
      expect(result.order_status_history[0].changed_by_user.first_name).toBe(
        'Samuel'
      );
    });

    it('getOrders strips staff notes and names for the client list', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders: [orderRow],
      });

      const result: any = await service.getOrders(undefined, 2);

      const json = JSON.stringify(result[0].order_status_history);
      expect(json).not.toContain('Samuel');
      expect(json).not.toContain('QA ready-reminder');
      expect(result[0].order_status_history[0].status).toBe('cancelled');
    });

    it('getOrders keeps the full history for the business list', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'business',
        jwtAllowedRoles: ['business'],
      });
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders: [orderRow],
      });

      const result: any = await service.getOrders(undefined, 2);

      expect(result[0].order_status_history[0].notes).toBe(
        'QA ready-reminder teardown'
      );
    });
  });

  describe('order list paging and summary', () => {
    const businessCtx = () => {
      hasuraUserService.getUser.mockResolvedValue(mockUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'business',
        jwtAllowedRoles: ['business'],
      });
    };

    it('getOrders without a page keeps the legacy query: persona scope only, no limit', async () => {
      businessCtx();
      hasuraSystemService.executeQuery.mockResolvedValue({ orders: [] });

      await service.getOrders(undefined);

      const [, variables] = hasuraSystemService.executeQuery.mock.calls[0];
      expect(variables).toEqual({
        filters: { business_id: { _eq: 'business-123' } },
        limit: null,
      });
    });

    it('getOrdersPage ANDs the cursor after the persona scope and the filters, and asks for one extra row', async () => {
      businessCtx();
      const rows = [1, 2, 3].map((n) => ({
        id: `o${n}`,
        created_at: `2026-12-13T10:0${n}:00.000000+00:00`,
      }));
      hasuraSystemService.executeQuery.mockResolvedValue({ orders: rows });

      const page = await service.getOrdersPage(
        { current_status: { _nin: ['delivered'] } },
        {
          pageSize: 2,
          cursor: { createdAt: '2026-12-13T11:00:00.000000+00:00', id: 'o9' },
        }
      );

      const [, variables] = hasuraSystemService.executeQuery.mock.calls[0];
      expect(variables.limit).toBe(3);
      expect(variables.filters._and[0]).toEqual({
        _and: [
          { business_id: { _eq: 'business-123' } },
          { current_status: { _nin: ['delivered'] } },
        ],
      });
      expect(variables.filters._and[1]).toEqual({
        _or: [
          { created_at: { _lt: '2026-12-13T11:00:00.000000+00:00' } },
          {
            created_at: { _eq: '2026-12-13T11:00:00.000000+00:00' },
            id: { _lt: 'o9' },
          },
        ],
      });
      expect(page.orders.map((o: any) => o.id)).toEqual(['o1', 'o2']);
      expect(page.has_more).toBe(true);
      expect(page.next_cursor).toEqual({
        created_at: '2026-12-13T10:02:00.000000+00:00',
        id: 'o2',
      });
    });

    it('getOrdersPage first page (no cursor) adds no cursor clause and reports no more rows', async () => {
      businessCtx();
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders: [{ id: 'o1', created_at: '2026-12-13T10:00:00+00:00' }],
      });

      const page = await service.getOrdersPage(undefined, { pageSize: 20 });

      const [, variables] = hasuraSystemService.executeQuery.mock.calls[0];
      expect(variables.filters).toEqual({
        business_id: { _eq: 'business-123' },
      });
      expect(variables.limit).toBe(21);
      expect(page.has_more).toBe(false);
      expect(page.next_cursor).toBeNull();
    });

    it('getOrdersSummary counts by group inside the business scope', async () => {
      businessCtx();
      hasuraSystemService.executeQuery.mockResolvedValue({
        active: { aggregate: { count: 4 } },
        completed: { aggregate: { count: 120 } },
        cancelled: { aggregate: { count: 9 } },
        failed: { aggregate: { count: 2 } },
      });

      const summary = await service.getOrdersSummary(undefined);

      expect(summary).toEqual({
        active: 4,
        completed: 120,
        cancelled: 9,
        failed: 2,
      });
      const [query, variables] = hasuraSystemService.executeQuery.mock.calls[0];
      expect(query).toContain('orders_aggregate');
      for (const group of ['active', 'completed', 'cancelled', 'failed']) {
        expect(variables[group]._and[0]).toEqual({
          business_id: { _eq: 'business-123' },
        });
      }
    });

    it('getOrdersSummary applies the same filters as the list (one location)', async () => {
      businessCtx();
      hasuraSystemService.executeQuery.mockResolvedValue({});

      await service.getOrdersSummary({ business_location_id: 'loc-1' });

      const [, variables] = hasuraSystemService.executeQuery.mock.calls[0];
      expect(variables.active._and[0]).toEqual({
        _and: [
          { business_id: { _eq: 'business-123' } },
          { business_location_id: { _eq: 'loc-1' } },
        ],
      });
    });

    it('getOrdersSummary is business-only', async () => {
      hasuraUserService.getUser.mockResolvedValue(mockClientUser);
      hasuraUserService.sessionPersonaContext.mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      });
      await expect(service.getOrdersSummary(undefined)).rejects.toMatchObject({
        status: 403,
      });
      expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
    });
  });

  describe('settlement copy for pay-at-pickup deposit orders', () => {
    it('labels the settlement deposit release as a settlement, not a refund', async () => {
      jest
        .spyOn(service as any, 'claimDepositForSettlement')
        .mockResolvedValue(true);
      const ledger = (service as any).depositLedgerService;

      await (service as any).releasePaidDepositHoldIfNeeded(
        {
          id: 'order-d',
          order_number: '14795691',
          payment_timing: 'pay_at_pickup',
          fulfillment_method: 'pickup',
          deposit_amount: 200,
          deposit_status: 'paid',
          deposit_mobile_payment_transaction_id: 'dep-txn-1',
        },
        'client-acct-1'
      );

      expect(ledger.releaseDepositToAvailable).toHaveBeenCalledWith(
        expect.objectContaining({
          depositTransactionId: 'dep-txn-1',
          memo: 'Deposit released for settlement of order 14795691',
        })
      );
    });
  });
});
