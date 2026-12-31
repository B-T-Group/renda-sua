jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { BusinessVerificationService } from '../business-verification/business-verification.service';
import { OrdersService } from './orders.service';

describe('Cash at Pickup end-to-end backend flows', () => {
  describe('PaymentRoutingService.hasActiveOnlinePaymentRail', () => {
    function makeRouting(rows: Array<{ name: string }>, stripeCountries = ['CA']) {
      const hasura = {
        executeQuery: jest.fn().mockResolvedValue({
          supported_payment_systems: rows,
        }),
      };
      const config = {
        get: jest.fn((key: string) =>
          key === 'stripe' ? { enabledCountries: stripeCountries } : undefined
        ),
      };
      return new PaymentRoutingService(hasura as never, config as never);
    }

    it('returns true for Stripe-enabled countries with active stripe row (CA)', async () => {
      const svc = makeRouting([{ name: 'stripe' }], ['CA']);
      expect(await svc.hasActiveOnlinePaymentRail('CA')).toBe(true);
    });

    it('returns true for Mobile Money countries with active MoMo provider (CM)', async () => {
      const svc = makeRouting([{ name: 'freemopay' }], ['CA']);
      expect(await svc.hasActiveOnlinePaymentRail('CM')).toBe(true);
    });

    it('returns false for cash-only markets with no active online provider (TG, CD, CI)', async () => {
      const svc = makeRouting([], ['CA']);
      expect(await svc.hasActiveOnlinePaymentRail('TG')).toBe(false);
      expect(await svc.hasActiveOnlinePaymentRail('CD')).toBe(false);
      expect(await svc.hasActiveOnlinePaymentRail('CI')).toBe(false);
    });

    it('does not treat a Stripe row as online when Stripe is disabled for that country', async () => {
      const svc = makeRouting([{ name: 'stripe' }], ['CA']);
      expect(await svc.hasActiveOnlinePaymentRail('TG')).toBe(false);
    });

    it('returns false for a blank country and when the rail lookup throws', async () => {
      const blank = makeRouting([{ name: 'freemopay' }], ['CA']);
      expect(await blank.hasActiveOnlinePaymentRail('')).toBe(false);
      expect(await blank.hasActiveOnlinePaymentRail(null)).toBe(false);

      const hasura = {
        executeQuery: jest.fn().mockRejectedValue(new Error('hasura down')),
      };
      const config = {
        get: jest.fn((key: string) =>
          key === 'stripe' ? { enabledCountries: ['CA'] } : undefined
        ),
      };
      const failing = new PaymentRoutingService(hasura as never, config as never);
      expect(await failing.hasActiveOnlinePaymentRail('CM')).toBe(false);
    });
  });

  describe('BusinessVerificationService cash-only market onboarding unlock', () => {
    it('skips Stripe Connect and Mobile Money phone verification for cash-only countries (TG)', async () => {
      const hasuraUser = {
        getUser: jest.fn().mockResolvedValue({
          id: 'u-tg',
          first_name: 'Kofi',
          last_name: 'M',
          email: 'kofi@example.com',
          business: {
            id: 'biz-tg',
            name: 'Maquis Lomé',
            merchant_agreement_version: 'v2',
            merchant_agreement_accepted_at: '2026-12-24T00:00:00Z',
          },
        }),
      };
      const hasuraSystem = { executeQuery: jest.fn().mockResolvedValue({ orders: [] }) };
      const paymentRouting = {
        resolveRailForUser: jest.fn().mockResolvedValue('mobile_money'),
        hasActiveOnlinePaymentRail: jest.fn().mockResolvedValue(false),
      };
      const merchantLifecycle = {
        recompute: jest.fn().mockResolvedValue(null),
        getBusinessSnapshot: jest.fn().mockResolvedValue({
          id: 'biz-tg',
          lifecycle_status: 'active',
          is_storefront_visible: true,
          can_accept_orders: true,
          is_verified: false,
          created_at: '2026-12-24T00:00:00Z',
        }),
        getCatalogStep: jest.fn().mockResolvedValue({
          complete: true,
          hasLocation: true,
          hasActiveInventory: true,
        }),
      };
      const contracts = {
        getContractStatus: jest.fn().mockResolvedValue({
          complete: true,
          boldSignEnabled: false,
          version: 'v2',
          acceptedAt: '2026-12-24T00:00:00Z',
        }),
      };
      const agreementProvider = {
        getBusinessCountryCode: jest.fn().mockResolvedValue('TG'),
      };
      const launchPromo = { getSlotForBusiness: jest.fn().mockResolvedValue(null) };

      const svc = new BusinessVerificationService(
        hasuraUser as never,
        hasuraSystem as never,
        {} as never,
        {} as never,
        paymentRouting as never,
        {} as never,
        merchantLifecycle as never,
        contracts as never,
        {} as never,
        agreementProvider as never,
        launchPromo as never,
        {} as never
      );

      const status = await svc.getStatus();
      expect(status.paymentRail).toBe('cash_only');
      expect(status.cashOnlyMarket).toBe(true);
      expect(status.hasActiveOnlineRail).toBe(false);
      expect(status.nextAction).toBe('complete');
      expect(status.steps).not.toHaveProperty('stripeConnect');
      expect(status.steps).not.toHaveProperty('mobilePaymentPhone');
    });
  });

  describe('OrdersService.completeCashPickupOrder & markCashPickupNoShow', () => {
    function makeOrdersService(order: Record<string, unknown>, cashSvc: Record<string, unknown>) {
      const orderStatusService = {
        updateOrderStatus: jest.fn().mockResolvedValue({ ...order, current_status: 'complete' }),
      };
      const hasuraSystemService = {
        executeMutation: jest.fn().mockResolvedValue({
          update_orders_by_pk: {
            ...order,
            current_status: 'complete',
            payment_status: 'paid',
          },
        }),
        executeQuery: jest.fn().mockResolvedValue({ failed_pickups: [] }),
      };
      const svc = Object.create(OrdersService.prototype) as OrdersService & Record<string, any>;
      svc.orderStatusService = orderStatusService;
      svc.hasuraSystemService = hasuraSystemService;
      svc.cashAtPickupService = cashSvc;
      svc.logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() };
      svc.requireBusinessOrderAccess = jest.fn().mockResolvedValue('merchant-user-1');
      svc.requireOrder = jest.fn().mockResolvedValue(order);
      svc.getOrderDetails = jest.fn().mockResolvedValue(order);
      svc.createStatusHistoryEntry = jest.fn().mockResolvedValue(undefined);
      svc.updateInventoryOnCompletion = jest.fn().mockResolvedValue(undefined);
      svc.updateReservedQuantities = jest.fn().mockResolvedValue(undefined);
      svc.findFailedPickupByOrderId = jest.fn().mockResolvedValue(null);
      return { svc, orderStatusService, hasuraSystemService };
    }

    it('returns already_complete without rewriting a collected cash order', async () => {
      const cashSvc = {
        applyCompletedOrderForgiveness: jest.fn(),
      };
      const order = {
        id: 'ord-cash-done',
        payment_method: 'cash_at_pickup',
        current_status: 'complete',
        cash_collected_at: '2026-12-24T15:00:00.000Z',
        cash_collected_by_user_id: 'merchant-user-1',
        client_id: 'client-1',
        client: { user_id: 'buyer-user-1' },
        order_items: [],
      };
      const { svc, orderStatusService, hasuraSystemService } = makeOrdersService(
        order,
        cashSvc
      );

      const res = await svc.completeCashPickupOrder('ord-cash-done');
      expect(res).toMatchObject({
        success: true,
        already_complete: true,
        strike_forgiven: false,
        cash_collected_at: '2026-12-24T15:00:00.000Z',
      });
      expect(orderStatusService.updateOrderStatus).not.toHaveBeenCalled();
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
      expect(cashSvc.applyCompletedOrderForgiveness).not.toHaveBeenCalled();
    });

    it('rejects completeCashPickupOrder before the order is ready_for_pickup', async () => {
      const { svc, orderStatusService } = makeOrdersService(
        {
          id: 'ord-cash-prep',
          payment_method: 'cash_at_pickup',
          current_status: 'preparing',
        },
        {}
      );
      await expect(svc.completeCashPickupOrder('ord-cash-prep')).rejects.toMatchObject({
        status: 400,
      });
      expect(orderStatusService.updateOrderStatus).not.toHaveBeenCalled();
    });

    it('completes a ready Cash at Pickup order with zero wallet movement and runs strike forgiveness', async () => {
      const cashSvc = {
        applyCompletedOrderForgiveness: jest
          .fn()
          .mockResolvedValue({ forgiven: true, clearedStrikeId: 's-1' }),
      };
      const order = {
        id: 'ord-cash-1',
        order_number: 'RS-1001',
        payment_method: 'cash_at_pickup',
        current_status: 'ready_for_pickup',
        client_id: 'client-1',
        client: { user_id: 'buyer-user-1' },
        order_items: [{ business_inventory_id: 'inv-1', quantity: 2 }],
      };
      const { svc, orderStatusService, hasuraSystemService } = makeOrdersService(order, cashSvc);

      const res = await svc.completeCashPickupOrder('ord-cash-1');
      expect(res.success).toBe(true);
      expect(res.strike_forgiven).toBe(true);
      expect(orderStatusService.updateOrderStatus).toHaveBeenCalledWith(
        'ord-cash-1',
        'complete',
        undefined,
        { viaCashPickupCompleteEndpoint: true }
      );
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledTimes(1);
      expect(svc.updateInventoryOnCompletion).toHaveBeenCalledTimes(1);
      expect(cashSvc.applyCompletedOrderForgiveness).toHaveBeenCalledWith({
        userId: 'buyer-user-1',
        clientId: 'client-1',
      });
    });

    it('rejects completeCashPickupOrder for non-cash orders', async () => {
      const { svc } = makeOrdersService(
        {
          id: 'ord-online-1',
          payment_method: 'online',
          current_status: 'ready_for_pickup',
        },
        {}
      );
      await expect(svc.completeCashPickupOrder('ord-online-1')).rejects.toThrow();
    });

    it('blocks Cash at Pickup no-show before grace window elapses and records strike after', async () => {
      const cashSvc = {
        loadCashPickupNoshowClock: jest
          .fn()
          .mockResolvedValueOnce({
            graceMinutes: 45,
            hours: 0.75,
            readyAt: '2026-12-24T12:00:00.000Z',
            opensAt: '2026-12-24T12:45:00.000Z',
            canCancel: false,
          })
          .mockResolvedValueOnce({
            graceMinutes: 45,
            hours: 0.75,
            readyAt: '2026-12-24T12:00:00.000Z',
            opensAt: '2026-12-24T12:45:00.000Z',
            canCancel: true,
          }),
        recordNoShowStrike: jest.fn().mockResolvedValue({
          strikeId: 'strike-1',
          strikes90d: 1,
          penalty: 'warning',
          cooldownUntil: null,
        }),
      };
      const order = {
        id: 'ord-cash-2',
        payment_method: 'cash_at_pickup',
        fulfillment_method: 'pickup',
        current_status: 'ready_for_pickup',
        business_id: 'biz-1',
        business_location_id: 'loc-1',
        client_id: 'client-1',
        client: { user_id: 'buyer-user-1' },
        currency: 'XAF',
        order_items: [{ business_inventory_id: 'inv-1', quantity: 1 }],
      };
      const { svc, orderStatusService } = makeOrdersService(order, cashSvc);

      await expect(
        svc.cancelUncollectedPickup({ orderId: 'ord-cash-2', failure_reason_id: '' })
      ).rejects.toThrow();

      const res = await svc.cancelUncollectedPickup({
        orderId: 'ord-cash-2',
        failure_reason_id: '',
        notes: 'Buyer never arrived',
      });
      expect(res.success).toBe(true);
      expect(res.refund_amount).toBe(0);
      expect(res.fee_retained).toBe(0);
      expect((res as any).strike).toEqual({
        id: 'strike-1',
        strikes_90d: 1,
        penalty: 'warning',
        cooldown_until: null,
      });
      expect(orderStatusService.updateOrderStatus).toHaveBeenCalledWith(
        'ord-cash-2',
        'failed',
        undefined,
        { viaFailPickupEndpoint: true }
      );
      expect(svc.updateReservedQuantities).toHaveBeenCalledWith(
        order.order_items,
        'decrement'
      );
    });

    it('returns the existing cash no-show without recording a second strike', async () => {
      const cashSvc = {
        loadCashPickupNoshowClock: jest.fn(),
        recordNoShowStrike: jest.fn(),
      };
      const order = {
        id: 'ord-cash-failed',
        payment_method: 'cash_at_pickup',
        fulfillment_method: 'pickup',
        current_status: 'failed',
        client_id: 'client-1',
        client: { user_id: 'buyer-user-1' },
        order_items: [],
      };
      const { svc, orderStatusService } = makeOrdersService(order, cashSvc);
      svc.findFailedPickupByOrderId = jest.fn().mockResolvedValue({ id: 'fp-1' });

      const res = await svc.cancelUncollectedPickup({
        orderId: 'ord-cash-failed',
        failure_reason_id: '',
      });
      expect(res.success).toBe(true);
      expect(res.refund_amount).toBe(0);
      expect(cashSvc.recordNoShowStrike).not.toHaveBeenCalled();
      expect(orderStatusService.updateOrderStatus).not.toHaveBeenCalled();
    });
  });

  describe('CheckoutPreflightService.resolve (Cash at Pickup pricing, caps, opt-out, cash-only market & standing)', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { CheckoutPreflightService } = require('./checkout-preflight.service');

    function makePreflight(opts: {
      country?: string;
      hasActiveOnlineRail?: boolean;
      allowCashAtPickup?: boolean;
      maxCashOrderAmount?: number | null;
      isDiaspora?: boolean;
      phoneVerified?: boolean;
      standing?: {
        eligible: boolean;
        blockerCode: string | null;
        blockerMessage: string | null;
        strikes90d: number;
        openCashOrdersCount: number;
        maxOpenCashOrders: number;
        completedCashOrdersCount: number;
        cooldownUntil: string | null;
        disabled: boolean;
      };
    }) {
      const country = opts.country ?? 'CM';
      const hasuraSystem = {
        executeQuery: jest.fn((q: string) => {
          if (q.includes('GetInventoryForPreflight')) {
            return Promise.resolve({
              business_inventory: [
                {
                  id: 'inv-1',
                  selling_price: 5000,
                  commission_bps: 700,
                  computed_available_quantity: 10,
                  is_active: true,
                  variant_price_overrides: [],
                  business_location: {
                    id: 'loc-1',
                    business_id: 'biz-1',
                    is_active: true,
                    is_restaurant: false,
                    allow_cash_at_pickup: opts.allowCashAtPickup ?? true,
                    max_cash_order_amount: opts.maxCashOrderAmount ?? null,
                    hours_confirmed: true,
                    pay_at_confirm: false,
                    operating_hours: null,
                    mobile_payment_phone: { is_verified: true },
                    accepting_orders: true,
                    paused_until: null,
                    business: {
                      id: 'biz-1',
                      name: 'Boutique Test',
                      can_accept_orders: true,
                      accepting_orders: true,
                      paused_until: null,
                      is_tax_exempt: false,
                      default_estimated_prep_minutes: 30,
                      user: { id: 'owner-1', country },
                    },
                    address: { country, state: 'Centre', city: 'Yaounde' },
                  },
                  item: {
                    id: 'item-1',
                    name: 'Riz 5kg',
                    currency: 'XAF',
                    weight: 5,
                    pay_on_delivery_enabled: false,
                    export_available: false,
                    moderation_status: 'approved',
                    pay_at_pickup_enabled: true,
                    shipping_enabled: false,
                    is_cooked_food: false,
                    item_variants: [],
                  },
                },
              ],
            });
          }
          if (q.includes('StripeCountries')) {
            return Promise.resolve({ supported_payment_systems: [{ country: 'CA' }] });
          }
          return Promise.resolve({ application_configurations: [] });
        }),
        getAccount: jest.fn().mockResolvedValue({ available_balance: 0 }),
      };
      const hasuraUser = {
        getUser: jest.fn().mockResolvedValue({
          id: 'buyer-1',
          phone_number: '+237670000000',
          phone_number_verified: opts.phoneVerified !== false,
          client: { id: 'client-1' },
        }),
      };
      const paymentRouting = {
        resolveOrderRail: jest.fn().mockResolvedValue({
          rail: country === 'CA' ? 'stripe' : 'mobile_money',
          source: opts.isDiaspora ? 'payer' : 'seller',
          isDiaspora: opts.isDiaspora === true,
        }),
        resolveRailForUser: jest.fn().mockResolvedValue(country === 'CA' ? 'stripe' : 'mobile_money'),
        hasActiveOnlinePaymentRail: jest
          .fn()
          .mockResolvedValue(opts.hasActiveOnlineRail ?? true),
        getUserCountryCode: jest.fn().mockResolvedValue(country),
        resolveTrustedPayerCountry: jest.fn().mockResolvedValue(country),
      };
      const mobilePayments = {
        getProviderForCountry: jest.fn().mockResolvedValue(null),
      };
      const mobilePhones = {
        listClientPhones: jest.fn().mockResolvedValue([]),
        resolveCheckoutPaymentPhone: jest.fn().mockResolvedValue(null),
      };
      const configService = { get: jest.fn().mockReturnValue(undefined) };
      const taxBuilder = {
        isTaxEnabledForCountry: jest.fn().mockReturnValue(false),
        normalizeCountryCode: jest.fn((c: string) => c),
      };
      const fulfillmentPromise = {
        timezoneForCountry: jest.fn().mockResolvedValue('Africa/Douala'),
        evaluateAsap: jest.fn().mockReturnValue({
          available: true,
          scheduleRequired: false,
          estimatedPrepMinutes: 30,
          estimatedReadyAt: '2026-12-24T13:00:00Z',
          estimatedFulfillBy: '2026-12-24T13:00:00Z',
        }),
      };
      const depositCalc = { calculateItemDeposit: jest.fn().mockReturnValue(null) };
      const serviceFeeSvc = { resolve: jest.fn().mockResolvedValue(500) };
      const variantInv = { retargetLines: jest.fn().mockResolvedValue(undefined) };
      const cashAtPickupSvc = {
        getBuyerCashStanding: jest.fn().mockResolvedValue(
          opts.standing ?? {
            eligible: true,
            blockerCode: null,
            blockerMessage: null,
            strikes90d: 0,
            openCashOrdersCount: 0,
            maxOpenCashOrders: 2,
            completedCashOrdersCount: 3,
            cooldownUntil: null,
            disabled: false,
          }
        ),
      };

      const service = new CheckoutPreflightService(
        hasuraSystem,
        hasuraUser,
        paymentRouting,
        mobilePayments,
        mobilePhones,
        {},
        configService,
        taxBuilder,
        { evaluate: jest.fn().mockResolvedValue({ available: true, reasons: [] }) },
        { trackInitiateCheckout: jest.fn() },
        fulfillmentPromise,
        { estimate: jest.fn().mockReturnValue(null) },
        depositCalc,
        serviceFeeSvc,
        variantInv,
        {},
        undefined,
        undefined,
        undefined,
        cashAtPickupSvc
      );
      return { service, serviceFeeSvc };
    }

    it('prices Cash at Pickup at merchant net price ($0 commission, $0 service fee) even in Canada (Stripe rail)', async () => {
      const { service, serviceFeeSvc } = makePreflight({ country: 'CA', hasActiveOnlineRail: true });
      const res = await service.resolve(
        {
          items: [{ business_inventory_id: 'inv-1', quantity: 2 }],
          fulfillment_method: 'pickup',
          payment_method: 'cash_at_pickup',
          provisional_country: 'CA',
        },
        true
      );
      expect(res.can_proceed).toBe(true);
      expect(res.cash_at_pickup_active).toBe(true);
      expect(res.groups[0].subtotal).toBe(10000); // 2 * 5000 (0% commission)
      expect(res.groups[0].service_fee).toBe(0);
      expect(res.groups[0].total).toBe(10000);
      expect(serviceFeeSvc.resolve).not.toHaveBeenCalled();
    });

    it('rejects Cash at Pickup for delivery orders', async () => {
      const { service } = makePreflight({ country: 'CM', hasActiveOnlineRail: true });
      const res = await service.resolve(
        {
          items: [{ business_inventory_id: 'inv-1', quantity: 1 }],
          fulfillment_method: 'delivery',
          payment_method: 'cash_at_pickup',
          provisional_country: 'CM',
        },
        true
      );
      expect(res.can_proceed).toBe(false);
      expect(res.blocking_errors.some((b: any) => b.code === 'CASH_AT_PICKUP_PICKUP_ONLY')).toBe(true);
    });

    it('respects online-market opt-out and max_cash_order_amount cap', async () => {
      const { service: optOutSvc } = makePreflight({
        country: 'CM',
        hasActiveOnlineRail: true,
        allowCashAtPickup: false,
      });
      const r1 = await optOutSvc.resolve(
        {
          items: [{ business_inventory_id: 'inv-1', quantity: 1 }],
          fulfillment_method: 'pickup',
          payment_method: 'cash_at_pickup',
          provisional_country: 'CM',
        },
        true
      );
      expect(r1.can_proceed).toBe(false);
      expect(r1.blocking_errors.some((b: any) => b.code === 'CASH_AT_PICKUP_NOT_ENABLED')).toBe(true);

      const { service: capSvc } = makePreflight({
        country: 'CM',
        hasActiveOnlineRail: true,
        maxCashOrderAmount: 8000,
      });
      const r2 = await capSvc.resolve(
        {
          items: [{ business_inventory_id: 'inv-1', quantity: 2 }],
          fulfillment_method: 'pickup',
          payment_method: 'cash_at_pickup',
          provisional_country: 'CM',
        },
        true
      );
      expect(r2.can_proceed).toBe(false);
      expect(r2.blocking_errors.some((b: any) => b.code === 'CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED')).toBe(true);
    });

    it('unlocks cash-only markets (Togo) automatically with $0 fees and blocks delivery', async () => {
      const { service } = makePreflight({
        country: 'TG',
        hasActiveOnlineRail: false,
        allowCashAtPickup: false, // ignored in cash-only markets
      });
      const pickup = await service.resolve(
        {
          items: [{ business_inventory_id: 'inv-1', quantity: 1 }],
          fulfillment_method: 'pickup',
          provisional_country: 'TG',
        },
        true
      );
      expect(pickup.can_proceed).toBe(true);
      expect(pickup.cash_only_market).toBe(true);
      expect(pickup.cash_at_pickup_active).toBe(true);
      expect(pickup.groups[0].subtotal).toBe(5000);
      expect(pickup.groups[0].service_fee).toBe(0);

      const delivery = await service.resolve(
        {
          items: [{ business_inventory_id: 'inv-1', quantity: 1 }],
          fulfillment_method: 'delivery',
          provisional_country: 'TG',
        },
        true
      );
      expect(delivery.can_proceed).toBe(false);
      expect(delivery.blocking_errors.some((b: any) => b.code === 'CASH_ONLY_MARKET_PICKUP_ONLY')).toBe(true);
    });

    it('blocks Cash at Pickup when buyer standing is in cooldown or at max open orders', async () => {
      const { service } = makePreflight({
        country: 'CM',
        hasActiveOnlineRail: true,
        standing: {
          eligible: false,
          blockerCode: 'CASH_PICKUP_COOLDOWN',
          blockerMessage: 'Paused for 14 days',
          strikes90d: 2,
          openCashOrdersCount: 0,
          maxOpenCashOrders: 2,
          completedCashOrdersCount: 1,
          cooldownUntil: '2027-01-07T00:00:00.000Z',
          disabled: false,
        },
      });
      const res = await service.resolve(
        {
          items: [{ business_inventory_id: 'inv-1', quantity: 1 }],
          fulfillment_method: 'pickup',
          payment_method: 'cash_at_pickup',
          provisional_country: 'CM',
        },
        true
      );
      expect(res.can_proceed).toBe(false);
      expect(res.blocking_errors.some((b: any) => b.code === 'CASH_PICKUP_COOLDOWN')).toBe(true);
      expect(res.cash_at_pickup_standing?.cooldown_until).toBe('2027-01-07T00:00:00.000Z');
    });

    it('blocks diaspora Cash at Pickup and unverified-phone standing', async () => {
      const { service: diasporaSvc } = makePreflight({
        country: 'CM',
        hasActiveOnlineRail: true,
        isDiaspora: true,
      });
      const diaspora = await diasporaSvc.resolve(
        {
          items: [{ business_inventory_id: 'inv-1', quantity: 1 }],
          fulfillment_method: 'pickup',
          payment_method: 'cash_at_pickup',
          provisional_country: 'CM',
        },
        true
      );
      expect(diaspora.can_proceed).toBe(false);
      expect(
        diaspora.blocking_errors.some(
          (b: any) => b.code === 'CASH_AT_PICKUP_DIASPORA_NOT_SUPPORTED'
        )
      ).toBe(true);

      const { service: phoneSvc } = makePreflight({
        country: 'CM',
        hasActiveOnlineRail: true,
        phoneVerified: false,
        standing: {
          eligible: false,
          blockerCode: 'CASH_PICKUP_PHONE_UNVERIFIED',
          blockerMessage: 'Verify your phone number',
          strikes90d: 0,
          openCashOrdersCount: 0,
          maxOpenCashOrders: 2,
          completedCashOrdersCount: 0,
          cooldownUntil: null,
          disabled: false,
        },
      });
      const phone = await phoneSvc.resolve(
        {
          items: [{ business_inventory_id: 'inv-1', quantity: 1 }],
          fulfillment_method: 'pickup',
          payment_method: 'cash_at_pickup',
          provisional_country: 'CM',
        },
        true
      );
      expect(phone.can_proceed).toBe(false);
      expect(
        phone.blocking_errors.some(
          (b: any) => b.code === 'CASH_PICKUP_PHONE_UNVERIFIED'
        )
      ).toBe(true);
    });

    it('prices eat-in Cash at Pickup at merchant net with zero service fee', async () => {
      const { service, serviceFeeSvc } = makePreflight({
        country: 'CM',
        hasActiveOnlineRail: true,
      });
      const res = await service.resolve(
        {
          items: [{ business_inventory_id: 'inv-1', quantity: 1 }],
          fulfillment_method: 'pickup',
          payment_method: 'cash_at_pickup',
          eat_in: true,
          provisional_country: 'CM',
        },
        true
      );
      expect(res.cash_at_pickup_active).toBe(true);
      expect(res.groups[0].service_fee).toBe(0);
      expect(serviceFeeSvc.resolve).not.toHaveBeenCalled();
    });
  });
});

describe('OrdersService.createOrder Cash at Pickup pickup-only check order', () => {
  const UNAVAILABLE = {
    available: false,
    estimatedDeliveryMinutes: null,
    reason: 'NO_ELIGIBLE_AGENT',
    ruleId: 'agent-in-region',
    metadata: {},
  };

  function inventory(country: string) {
    return {
      id: 'inv-cash-1',
      computed_available_quantity: 10,
      selling_price: 5000,
      is_active: true,
      business_location_id: 'loc-cash-1',
      item_variant_id: null,
      variant_price_overrides: [],
      item_variant: null,
      business_location: {
        id: 'loc-cash-1',
        business_id: 'biz-cash-1',
        is_active: true,
        operating_hours: null,
        allow_cash_at_pickup: true,
        max_cash_order_amount: null,
        mobile_payment_phone: { is_verified: true },
        address: { country, city: 'Douala', state: 'Littoral', latitude: 4.05, longitude: 9.7 },
        business: {
          id: 'biz-cash-1',
          name: 'Cash Store',
          can_accept_orders: true,
          is_verified: true,
          user: { id: 'merchant-cash', country },
        },
      },
      item: {
        id: 'item-cash-1',
        name: 'Rice',
        moderation_status: 'approved',
        pay_on_delivery_enabled: true,
        pay_at_pickup_enabled: true,
        shipping_enabled: false,
        currency: 'XAF',
        weight: 1,
        max_order_quantity: null,
        item_variants: [],
        item_sub_category: { item_category: { name: 'Groceries' } },
      },
    };
  }

  /** Real createOrder on a prototype instance; delivery is always unavailable. */
  async function placeDelivery(opts: {
    country: string;
    hasActiveOnlineRail: boolean;
    paymentMethod?: string;
  }) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = Object.create(OrdersService.prototype) as any;
    svc.logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn(), debug: jest.fn() };
    svc.hasuraUserService = {
      getUser: jest.fn().mockResolvedValue({
        id: 'client-user-cash',
        phone_number: '+237670000000',
        active_persona: 'client',
        client: { id: 'client-cash-1' },
      }),
      sessionPersonaContext: jest.fn().mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      }),
    };
    svc.hasuraSystemService = {
      getAllUserAddresses: jest.fn().mockResolvedValue([
        {
          id: 'addr-cash-1',
          address_line_1: '1 Rue',
          city: 'Douala',
          state: 'Littoral',
          postal_code: '00237',
          country: opts.country,
          latitude: 4.06,
          longitude: 9.71,
        },
      ]),
      executeQuery: jest.fn(async (q: string) => {
        if (q.includes('business_inventory(')) return { business_inventory: [inventory(opts.country)] };
        if (q.includes('item_deals')) return { item_deals: [] };
        return { supported_payment_systems: [] };
      }),
      executeMutation: jest.fn().mockResolvedValue({}),
    };
    svc.configService = { get: jest.fn().mockReturnValue(undefined) };
    svc.orderAcceptanceService = {
      isLocationAcceptingOrders: jest.fn().mockResolvedValue(true),
      isBusinessAcceptingOrders: jest.fn().mockResolvedValue(true),
      getBusinessTiming: jest.fn().mockResolvedValue({ defaultEstimatedPrepMinutes: 15 }),
    };
    svc.paymentRoutingService = {
      hasActiveOnlinePaymentRail: jest.fn().mockResolvedValue(opts.hasActiveOnlineRail),
      resolveOrderRail: jest.fn().mockResolvedValue({ rail: 'mobile_money', isDiaspora: false }),
    };
    jest.spyOn(svc, 'assertMerchantOpenForCheckout').mockResolvedValue(undefined);
    jest.spyOn(svc, 'dedicatedCoverageWindow').mockResolvedValue(null);
    const evaluate = jest.fn().mockResolvedValue(UNAVAILABLE);
    svc.deliveryAvailabilityService = { evaluate };

    let error: any = null;
    try {
      await svc.createOrder({
        fulfillment_method: 'delivery',
        payment_timing: 'pay_now',
        ...(opts.paymentMethod ? { payment_method: opts.paymentMethod } : {}),
        phone_number: '+237670000000',
        items: [{ business_inventory_id: 'inv-cash-1', quantity: 1 }],
        delivery_address_id: 'addr-cash-1',
      });
    } catch (e) {
      error = e;
    }
    return { error, evaluate, executeMutation: svc.hasuraSystemService.executeMutation };
  }

  it('cash_at_pickup + delivery returns 400 CASH_AT_PICKUP_PICKUP_ONLY even when delivery is unavailable', async () => {
    const r = await placeDelivery({ country: 'CM', hasActiveOnlineRail: true, paymentMethod: 'cash_at_pickup' });
    expect(r.error?.getStatus?.()).toBe(400);
    expect(r.error?.getResponse?.()).toMatchObject({ error: 'CASH_AT_PICKUP_PICKUP_ONLY' });
    expect(r.evaluate).not.toHaveBeenCalled();
    expect(r.executeMutation).not.toHaveBeenCalled();
  });

  it('cash-only market delivery returns 400 CASH_ONLY_MARKET_PICKUP_ONLY even when delivery is unavailable', async () => {
    const r = await placeDelivery({ country: 'TG', hasActiveOnlineRail: false });
    expect(r.error?.getStatus?.()).toBe(400);
    expect(r.error?.getResponse?.()).toMatchObject({ error: 'CASH_ONLY_MARKET_PICKUP_ONLY' });
    expect(r.evaluate).not.toHaveBeenCalled();
  });

  it('non-cash delivery still returns 400 DELIVERY_UNAVAILABLE when delivery is unavailable', async () => {
    const r = await placeDelivery({ country: 'CM', hasActiveOnlineRail: true });
    expect(r.error?.getStatus?.()).toBe(400);
    expect(r.error?.getResponse?.()).toMatchObject({ error: 'DELIVERY_UNAVAILABLE' });
    expect(r.evaluate).toHaveBeenCalled();
  });
});

describe('OrdersService.createOrder Cash at Pickup write-path gates', () => {
  function pickupInventory(opts: {
    country: string;
    allowCashAtPickup?: boolean;
    maxCashOrderAmount?: number | null;
  }) {
    return {
      id: 'inv-cash-1',
      computed_available_quantity: 10,
      selling_price: 5000,
      is_active: true,
      business_location_id: 'loc-cash-1',
      item_variant_id: null,
      variant_price_overrides: [],
      item_variant: null,
      business_location: {
        id: 'loc-cash-1',
        business_id: 'biz-cash-1',
        is_active: true,
        operating_hours: null,
        allow_cash_at_pickup: opts.allowCashAtPickup ?? true,
        max_cash_order_amount: opts.maxCashOrderAmount ?? null,
        mobile_payment_phone: { is_verified: true },
        address: { country: opts.country, city: 'Douala', state: 'Littoral' },
        business: {
          id: 'biz-cash-1',
          name: 'Cash Store',
          can_accept_orders: true,
          is_verified: true,
          is_tax_exempt: true,
          user: { id: 'merchant-cash', country: opts.country },
        },
      },
      item: {
        id: 'item-cash-1',
        name: 'Rice',
        moderation_status: 'approved',
        pay_on_delivery_enabled: true,
        pay_at_pickup_enabled: true,
        shipping_enabled: false,
        currency: 'XAF',
        weight: 1,
        max_order_quantity: null,
        item_variants: [],
        item_sub_category: { item_category: { name: 'Groceries' } },
      },
    };
  }

  async function placePickup(opts: {
    country: string;
    hasActiveOnlineRail: boolean;
    paymentMethod?: string;
    allowCashAtPickup?: boolean;
    maxCashOrderAmount?: number | null;
    phoneVerified?: boolean;
    standing?: Record<string, unknown>;
    isDiaspora?: boolean;
  }) {
    const svc = Object.create(OrdersService.prototype) as any;
    svc.logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn(), debug: jest.fn() };
    svc.hasuraUserService = {
      getUser: jest.fn().mockResolvedValue({
        id: 'client-user-cash',
        phone_number: '+237670000000',
        phone_number_verified: opts.phoneVerified !== false,
        active_persona: 'client',
        client: { id: 'client-cash-1' },
      }),
      sessionPersonaContext: jest.fn().mockReturnValue({
        jwtDefaultRole: 'client',
        jwtAllowedRoles: ['client'],
      }),
    };
    svc.hasuraSystemService = {
      getAccount: jest.fn().mockResolvedValue({ available_balance: 0 }),
      executeQuery: jest.fn(async (q: string) => {
        if (q.includes('business_inventory(')) {
          return {
            business_inventory: [
              pickupInventory({
                country: opts.country,
                allowCashAtPickup: opts.allowCashAtPickup,
                maxCashOrderAmount: opts.maxCashOrderAmount,
              }),
            ],
          };
        }
        if (q.includes('item_deals')) return { item_deals: [] };
        return { supported_payment_systems: [] };
      }),
      executeMutation: jest.fn().mockResolvedValue({}),
    };
    svc.configService = { get: jest.fn().mockReturnValue(undefined) };
    svc.orderAcceptanceService = {
      isLocationAcceptingOrders: jest.fn().mockResolvedValue(true),
      isBusinessAcceptingOrders: jest.fn().mockResolvedValue(true),
      getBusinessTiming: jest.fn().mockResolvedValue({ defaultEstimatedPrepMinutes: 15 }),
    };
    svc.paymentRoutingService = {
      hasActiveOnlinePaymentRail: jest.fn().mockResolvedValue(opts.hasActiveOnlineRail),
      resolveOrderRail: jest.fn().mockResolvedValue({
        rail: 'mobile_money',
        isDiaspora: opts.isDiaspora === true,
      }),
      getUserCountryCode: jest.fn().mockResolvedValue(opts.country),
      resolveTrustedPayerCountry: jest.fn().mockResolvedValue(opts.country),
    };
    svc.cashAtPickupService = {
      getBuyerCashStanding: jest.fn().mockResolvedValue(
        opts.standing ?? {
          eligible: true,
          blockerCode: null,
          blockerMessage: null,
          strikes90d: 0,
          openCashOrdersCount: 0,
          maxOpenCashOrders: 2,
          completedCashOrdersCount: 1,
          cooldownUntil: null,
          disabled: false,
        }
      ),
    };
    jest.spyOn(svc, 'assertMerchantOpenForCheckout').mockResolvedValue(undefined);
    jest.spyOn(svc, 'dedicatedCoverageWindow').mockResolvedValue(null);

    let error: any = null;
    try {
      await svc.createOrder({
        fulfillment_method: 'pickup',
        payment_timing: 'pay_at_pickup',
        ...(opts.paymentMethod ? { payment_method: opts.paymentMethod } : {}),
        phone_number: '+237670000000',
        items: [{ business_inventory_id: 'inv-cash-1', quantity: 1 }],
      });
    } catch (e) {
      error = e;
    }
    return {
      error,
      executeMutation: svc.hasuraSystemService.executeMutation,
      getBuyerCashStanding: svc.cashAtPickupService.getBuyerCashStanding,
    };
  }

  it('rejects Cash at Pickup when the online-market location opted out', async () => {
    const r = await placePickup({
      country: 'CM',
      hasActiveOnlineRail: true,
      paymentMethod: 'cash_at_pickup',
      allowCashAtPickup: false,
    });
    expect(r.error?.getStatus?.()).toBe(400);
    expect(r.error?.getResponse?.()).toMatchObject({
      error: 'CASH_AT_PICKUP_NOT_ENABLED',
    });
    expect(r.executeMutation).not.toHaveBeenCalled();
  });

  it('returns 403 when Cash at Pickup standing is in cooldown', async () => {
    const r = await placePickup({
      country: 'CM',
      hasActiveOnlineRail: true,
      paymentMethod: 'cash_at_pickup',
      standing: {
        eligible: false,
        blockerCode: 'CASH_PICKUP_COOLDOWN',
        blockerMessage: 'Paused for 14 days',
        cooldownUntil: '2027-01-07T00:00:00.000Z',
      },
    });
    expect(r.error?.getStatus?.()).toBe(403);
    expect(r.error?.getResponse?.()).toMatchObject({
      error: 'CASH_PICKUP_COOLDOWN',
      cooldown_until: '2027-01-07T00:00:00.000Z',
    });
    expect(r.executeMutation).not.toHaveBeenCalled();
  });

  it('forces cash standing checks for cash-only pickup even without payment_method', async () => {
    const r = await placePickup({
      country: 'TG',
      hasActiveOnlineRail: false,
      standing: {
        eligible: false,
        blockerCode: 'CASH_PICKUP_PHONE_UNVERIFIED',
        blockerMessage: 'Verify your phone number',
        cooldownUntil: null,
      },
    });
    expect(r.getBuyerCashStanding).toHaveBeenCalled();
    expect(r.error?.getStatus?.()).toBe(400);
    expect(r.error?.getResponse?.()).toMatchObject({
      error: 'CASH_PICKUP_PHONE_UNVERIFIED',
    });
    expect(r.executeMutation).not.toHaveBeenCalled();
  });

  it('rejects Cash at Pickup above the location max_cash_order_amount', async () => {
    const r = await placePickup({
      country: 'CM',
      hasActiveOnlineRail: true,
      paymentMethod: 'cash_at_pickup',
      maxCashOrderAmount: 4000,
    });
    expect(r.error?.getStatus?.()).toBe(400);
    expect(r.error?.getResponse?.()).toMatchObject({
      error: 'CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED',
    });
    expect(r.executeMutation).not.toHaveBeenCalled();
  });
});
