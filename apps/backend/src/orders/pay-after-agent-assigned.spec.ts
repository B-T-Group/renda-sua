import { HttpException, HttpStatus } from '@nestjs/common';
import {
  DEFAULT_PAY_AFTER_AGENT_MAX_MISSES,
  isPayAfterAgentAssignedCandidate,
  isPayAfterAgentAssignedUnpaid,
  isUniqueConstraintError,
  resolvePayAfterAgentAssigned,
  sanitizePublicPushImageUrl,
} from './pay-after-agent-assigned.util';
import {
  buildAgentOrderPaidPushMessage,
  buildDeliveryAgentAssignedPushMessage,
  buildMerchantSwitchedToPickupPushMessage,
  buildOrderNoAgentPushMessage,
} from '../notifications/wallet-credit-push.messages';
import { CookedFoodPickupFlowService } from './cooked-food-pickup-flow.service';
import { OrdersService } from './orders.service';
const { NotificationsService } = jest.requireActual('../notifications/notifications.service');

describe('Pay Now + Delivery deferred timing (pay_after_agent_assigned)', () => {
  describe('1. Eligibility predicate & repeat non-payer fallback', () => {
    const baseInput = {
      fulfillment: 'delivery',
      paymentTiming: 'pay_now',
      rail: 'mobile_money',
      isDiaspora: false,
      canPayWithWallet: false,
      isZeroOrder: false,
      isCashAtDelivery: false,
      isCashAtPickup: false,
      payAfterMerchantConfirm: false,
      isRestaurantLocation: false,
      cookedFoodFulfillment: false,
      unpaidMissCount: 0,
      maxMisses: DEFAULT_PAY_AFTER_AGENT_MAX_MISSES,
    };

    it('enables deferred timing for non-restaurant MoMo Pay Now delivery when misses < 3', () => {
      expect(isPayAfterAgentAssignedCandidate(baseInput)).toBe(true);
      expect(resolvePayAfterAgentAssigned(baseInput)).toBe(true);
      expect(resolvePayAfterAgentAssigned({ ...baseInput, unpaidMissCount: 2 })).toBe(true);
    });

    it('falls back to classic Pay Now at placement after 3 unpaid misses', () => {
      expect(resolvePayAfterAgentAssigned({ ...baseInput, unpaidMissCount: 3 })).toBe(false);
      expect(resolvePayAfterAgentAssigned({ ...baseInput, unpaidMissCount: 5 })).toBe(false);
    });

    it('excludes restaurants, cooked food, Stripe, wallet, pickup, shipping, diaspora, and cash_at_delivery', () => {
      expect(resolvePayAfterAgentAssigned({ ...baseInput, isRestaurantLocation: true })).toBe(false);
      expect(resolvePayAfterAgentAssigned({ ...baseInput, cookedFoodFulfillment: true })).toBe(false);
      expect(resolvePayAfterAgentAssigned({ ...baseInput, rail: 'stripe' })).toBe(false);
      expect(resolvePayAfterAgentAssigned({ ...baseInput, canPayWithWallet: true })).toBe(false);
      expect(resolvePayAfterAgentAssigned({ ...baseInput, isZeroOrder: true })).toBe(false);
      expect(resolvePayAfterAgentAssigned({ ...baseInput, fulfillment: 'pickup' })).toBe(false);
      expect(resolvePayAfterAgentAssigned({ ...baseInput, fulfillment: 'shipping' })).toBe(false);
      expect(resolvePayAfterAgentAssigned({ ...baseInput, isDiaspora: true })).toBe(false);
      expect(resolvePayAfterAgentAssigned({ ...baseInput, isCashAtDelivery: true })).toBe(false);
      expect(resolvePayAfterAgentAssigned({ ...baseInput, payAfterMerchantConfirm: true })).toBe(false);
    });
  });

  describe('2-3. READY allowed while unpaid; pickup blocked while unpaid', () => {
    it('allows completePreparation while unpaid for pay_after_agent_assigned (unlike pay_after_merchant_confirm)', () => {
      const svc = Object.create(OrdersService.prototype) as any;
      expect(() =>
        svc.assertPayAfterPaidBeforeReady({
          pay_after_merchant_confirm: false,
          pay_after_agent_assigned: true,
          payment_status: 'pending',
        })
      ).not.toThrow();

      expect(() =>
        svc.assertPayAfterPaidBeforeReady({
          pay_after_merchant_confirm: true,
          payment_status: 'pending',
        })
      ).toThrow(HttpException);
    });

    it('blocks pickUpOrder while pay_after_agent_assigned is unpaid', async () => {
      const svc = Object.create(OrdersService.prototype) as any;
      svc.hasuraUserService = {
        getUser: jest.fn().mockResolvedValue({
          id: 'agent-user-1',
          active_persona: 'agent',
          agent: { id: 'agent-1' },
        }),
      };
      svc.requireActivePersona = jest.fn();
      svc.requireAgentRecord = jest.fn().mockReturnValue({ id: 'agent-1' });
      svc.getOrderDetails = jest.fn().mockResolvedValue({
        id: 'ord-1',
        order_number: 'ORD-100',
        assigned_agent_id: 'agent-1',
        current_status: 'assigned_to_agent',
        fulfillment_method: 'delivery',
        pay_after_agent_assigned: true,
        payment_status: 'pending',
      });
      svc.assertNotCarrierShipping = jest.fn();

      await expect(svc.pickUpOrder({ orderId: 'ord-1' })).rejects.toMatchObject({
        status: HttpStatus.PAYMENT_REQUIRED,
      });
      expect(
        isPayAfterAgentAssignedUnpaid({
          pay_after_agent_assigned: true,
          payment_status: 'pending',
        })
      ).toBe(true);
    });
  });

  describe('5 & 11. Agent acceptance triggers idempotent payment initiation & delays pickup monitor', () => {
    function makeOrdersServiceForAssign(overrides: Record<string, any> = {}) {
      const svc = Object.create(OrdersService.prototype) as any;
      svc.logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
      svc.orderOffersService = { handleOrderAssigned: jest.fn().mockResolvedValue(undefined) };
      svc.orderPickupMonitorService = { startMonitoring: jest.fn().mockResolvedValue(undefined) };
      svc.designatedFirst = { onAssigned: jest.fn().mockResolvedValue(undefined) };
      svc.notificationsService = {
        sendDeliveryAgentAssignedNotification: jest.fn().mockResolvedValue({ sent: true, deduplicated: false }),
        sendAgentOrderPaidPush: jest.fn().mockResolvedValue(undefined),
      };
      svc.hasuraSystemService = {
        executeQuery: jest.fn().mockResolvedValue({
          application_configurations: [{ number_value: 15 }],
          order_status_history_aggregate: { aggregate: { count: 1 } },
        }),
        executeMutation: jest.fn().mockResolvedValue({ update_orders: { affected_rows: 1 } }),
        getAccount: jest.fn().mockResolvedValue({ id: 'acc-1', available_balance: 0 }),
      };
      svc.mobilePaymentsDatabaseService = {
        listOrderTransactionsByStatus: jest.fn().mockResolvedValue([]),
        getPendingOrderPaymentTransactionByOrderNumber: jest.fn().mockResolvedValue(null),
        createTransaction: jest.fn().mockResolvedValue({ id: 'tx-1', status: 'pending' }),
        updateTransaction: jest.fn().mockResolvedValue(undefined),
      };
      svc.mobilePaymentsService = {
        validatePaymentRequest: jest.fn().mockResolvedValue(null),
        initiatePayment: jest.fn().mockResolvedValue({ success: true, transactionId: 'prov-1' }),
        scheduleMockCallback: jest.fn().mockResolvedValue(undefined),
      };
      svc.waitAndExecuteScheduleService = {
        scheduleAcceptanceTimeout: jest.fn().mockResolvedValue(undefined),
      };
      svc.orderMomoContext = jest.fn().mockResolvedValue({
        provider: 'freemopay',
        itemCountry: 'CM',
        payerUserId: 'client-user-1',
      });
      svc.resolveOrderMobileMoneyPhone = jest.fn().mockReturnValue('+237670000000');
      svc.buildOrderPaymentAttemptReference = jest.fn().mockReturnValue('ORD-100-1');
      svc.resetOrderPaymentFailure = jest.fn().mockResolvedValue(undefined);
      svc.onOrderPaymentFailed = jest.fn().mockResolvedValue(undefined);
      svc.getOrderDetails = jest.fn().mockResolvedValue({
        id: 'ord-1',
        order_number: 'ORD-100',
        current_status: 'assigned_to_agent',
        assigned_agent_id: 'agent-1',
        assigned_at: '2027-01-01T15:00:00Z',
        pay_after_agent_assigned: true,
        payment_status: 'pending',
        total_amount: 5000,
        currency: 'XAF',
        client: { user_id: 'client-user-1', user: { id: 'client-user-1', email: 'c@test.com', preferred_language: 'en' } },
        assigned_agent: {
          id: 'agent-1',
          user_id: 'agent-user-1',
          user: {
            id: 'agent-user-1',
            first_name: 'Jean',
            last_name: 'Dupont',
            profile_picture_url: 'https://cdn.rendasua.com/agents/jean.jpg',
          },
        },
        ...overrides,
      });
      return svc;
    }

    it('initiates MoMo payment once on assignment, skips pickup monitor while unpaid, and notifies customer with photo', async () => {
      const svc = makeOrdersServiceForAssign();
      await svc.onOrderAssignedToAgent('ord-1', 'agent-1');

      expect(svc.orderPickupMonitorService.startMonitoring).not.toHaveBeenCalled();
      expect(svc.mobilePaymentsDatabaseService.createTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          entity_id: 'ORD-100',
          idempotency_key: 'pay-after-assign:ord-1',
        })
      );
      expect(svc.mobilePaymentsService.initiatePayment).toHaveBeenCalledTimes(1);
      expect(svc.waitAndExecuteScheduleService.scheduleAcceptanceTimeout).toHaveBeenCalledWith(
        'order.cooked_food_unpaid_cancel',
        { order_id: 'ord-1' },
        900
      );
      expect(svc.notificationsService.sendDeliveryAgentAssignedNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          clientUserId: 'client-user-1',
          agentName: 'Jean Dupont',
          agentPhotoUrl: 'https://cdn.rendasua.com/agents/jean.jpg',
          paymentRequested: true,
          isReassignment: false,
        })
      );
    });

    it('does not call provider a second time if DB unique constraint fires (concurrent duplicate acceptance)', async () => {
      const svc = makeOrdersServiceForAssign();
      svc.mobilePaymentsDatabaseService.createTransaction.mockRejectedValue(
        new Error('Uniqueness violation. duplicate key value violates unique constraint "mobile_payment_transactions_one_pending_order_uidx"')
      );
      expect(isUniqueConstraintError(new Error('23505 duplicate key'))).toBe(true);

      await svc.onOrderAssignedToAgent('ord-1', 'agent-1');
      expect(svc.mobilePaymentsService.initiatePayment).not.toHaveBeenCalled();
    });

    it('does not initiate a second request if a pending transaction already exists (agent drop + new agent accept)', async () => {
      const svc = makeOrdersServiceForAssign({ reassignment_count: 1 });
      svc.mobilePaymentsDatabaseService.getPendingOrderPaymentTransactionByOrderNumber.mockResolvedValue({
        id: 'tx-existing',
        status: 'pending',
      });

      await svc.onOrderAssignedToAgent('ord-1', 'agent-2');
      expect(svc.mobilePaymentsService.initiatePayment).not.toHaveBeenCalled();
      expect(svc.notificationsService.sendDeliveryAgentAssignedNotification).toHaveBeenCalledWith(
        expect.objectContaining({ isReassignment: true })
      );
    });
  });

  describe('6-8. Notification copy, rich push photo, and DB deduplication', () => {
    it('sanitizes public HTTPS image URLs for rich push notifications', () => {
      expect(sanitizePublicPushImageUrl('https://cdn.rendasua.com/a.jpg')).toBe(
        'https://cdn.rendasua.com/a.jpg'
      );
      expect(sanitizePublicPushImageUrl('http://insecure.example/a.jpg')).toBeNull();
      expect(sanitizePublicPushImageUrl('https://localhost/a.jpg')).toBeNull();
      expect(sanitizePublicPushImageUrl(null)).toBeNull();
    });

    it('formats EN and FR messages properly (FR uses ’ and NBSP before !)', () => {
      const en = buildDeliveryAgentAssignedPushMessage({
        orderNumber: '12345',
        agentName: 'Jean Dupont',
        preferredLanguage: 'en',
        paymentRequested: true,
      });
      expect(en.title).toBe('Delivery agent assigned!');
      expect(en.body).toContain('Jean Dupont has been assigned to deliver your order 12345.');
      expect(en.body).toContain('Please complete your payment');

      const fr = buildDeliveryAgentAssignedPushMessage({
        orderNumber: '12345',
        agentName: 'Jean Dupont',
        preferredLanguage: 'fr',
      });
      expect(fr.title).toBe('Livreur assigné !');

      const noAgentEn = buildOrderNoAgentPushMessage({
        orderNumber: '12345',
        preferredLanguage: 'en',
        canSwitchToPickup: true,
      });
      expect(noAgentEn.body).toContain(
        "Unfortunately, we couldn't find an available delivery agent in your area. You can choose to pick up your order directly from the store instead."
      );

      const noAgentFr = buildOrderNoAgentPushMessage({
        orderNumber: '12345',
        preferredLanguage: 'fr',
        canSwitchToPickup: true,
      });
      expect(noAgentFr.body).toContain('prête !');
      expect(noAgentFr.body).toContain('n’avons');

      expect(buildAgentOrderPaidPushMessage({ orderNumber: '12345', preferredLanguage: 'en' }).title).toContain('Payment received');
      expect(buildMerchantSwitchedToPickupPushMessage({ orderNumber: '12345', preferredLanguage: 'en' }).title).toContain('switched to store pickup');
    });

    it('deduplicates notifications via user_messages on_conflict and attaches richContent.image + mutableContent', async () => {
      const notif = Object.create(NotificationsService.prototype) as any;
      notif.logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() };
      notif.configService = { get: jest.fn().mockReturnValue({ enabled: true }) };
      notif.sendPushNotificationByUserId = jest.fn().mockResolvedValue({ webSent: 0, expoSent: 1 });
      notif.hasuraSystemService = {
        executeMutation: jest
          .fn()
          .mockResolvedValueOnce({ insert_user_messages_one: { id: 'msg-1' } })
          .mockResolvedValueOnce({ insert_user_messages_one: null }),
      };

      const first = await notif.sendDeliveryAgentAssignedNotification({
        clientUserId: 'user-1',
        preferredLanguage: 'en',
        orderId: 'ord-1',
        orderNumber: '12345',
        agentId: 'agent-1',
        agentName: 'Jean Dupont',
        agentPhotoUrl: 'https://cdn.rendasua.com/jean.jpg',
        dedupeKey: 'agent_assigned:ord-1:agent-1:t1',
      });
      expect(first).toEqual({ sent: true, deduplicated: false });
      expect(notif.sendPushNotificationByUserId).toHaveBeenCalledTimes(1);
      expect(notif.sendPushNotificationByUserId).toHaveBeenCalledWith(
        'user-1',
        'Delivery agent assigned!',
        expect.any(String),
        expect.objectContaining({ url: '/orders/ord-1', imageUrl: 'https://cdn.rendasua.com/jean.jpg' }),
        expect.objectContaining({
          richContent: { image: 'https://cdn.rendasua.com/jean.jpg' },
          mutableContent: true,
        })
      );

      // Second call with same dedupeKey returns null from on_conflict -> no second push!
      const second = await notif.sendDeliveryAgentAssignedNotification({
        clientUserId: 'user-1',
        orderId: 'ord-1',
        orderNumber: '12345',
        agentId: 'agent-1',
        agentName: 'Jean Dupont',
        agentPhotoUrl: 'https://cdn.rendasua.com/jean.jpg',
        dedupeKey: 'agent_assigned:ord-1:agent-1:t1',
      });
      expect(second).toEqual({ sent: false, deduplicated: true });
      expect(notif.sendPushNotificationByUserId).toHaveBeenCalledTimes(1);
    });
  });

  describe('10. Unpaid timeout, retry, and payment finalize starts pickup monitor', () => {
    it('shouldCancelUnpaid allows assigned_to_agent for unpaid pay_after_agent_assigned orders', async () => {
      const flow = Object.create(CookedFoodPickupFlowService.prototype) as any;
      flow.loadOrder = jest.fn().mockResolvedValue({
        id: 'ord-1',
        current_status: 'assigned_to_agent',
        pay_after_agent_assigned: true,
        payment_status: 'pending',
      });
      await expect(flow.shouldCancelUnpaid('ord-1')).resolves.toEqual({
        success: true,
        shouldCancel: true,
      });

      flow.loadOrder.mockResolvedValue({
        id: 'ord-1',
        current_status: 'assigned_to_agent',
        pay_after_agent_assigned: true,
        payment_status: 'paid',
      });
      await expect(flow.shouldCancelUnpaid('ord-1')).resolves.toEqual({
        success: true,
        shouldCancel: false,
        reason: 'already_paid',
      });
    });

    it('cancelUnpaidCookedFoodAfterConfirm cancels with allowAssignedUnpaid + notifyViaStatusUpdated and releases agent hold', async () => {
      const svc = Object.create(OrdersService.prototype) as any;
      svc.getOrderDetails = jest.fn().mockResolvedValue({
        id: 'ord-1',
        order_number: 'ORD-100',
        current_status: 'assigned_to_agent',
        assigned_agent_id: 'agent-1',
        pay_after_agent_assigned: true,
        payment_status: 'pending',
        currency: 'XAF',
        assigned_agent: { user_id: 'agent-user-1' },
      });
      svc.orderCleanupService = {
        cancelUnpaidPendingPaymentAsSystem: jest.fn().mockResolvedValue({ cancelled: true }),
      };
      svc.supersedePendingOrderTxsOnCancel = jest.fn().mockResolvedValue(undefined);
      svc.orderPickupMonitorService = { clearMonitoring: jest.fn().mockResolvedValue(undefined) };
      svc.releaseAgentHoldOnUnpaidCancel = jest.fn().mockResolvedValue(undefined);

      const res = await svc.cancelUnpaidCookedFoodAfterConfirm('ord-1');
      expect(res.cancelled).toBe(true);
      expect(svc.orderCleanupService.cancelUnpaidPendingPaymentAsSystem).toHaveBeenCalledWith(
        'ord-1',
        expect.any(String),
        expect.objectContaining({
          allowAssignedUnpaid: true,
          notifyViaStatusUpdated: true,
          releaseInventory: true,
        })
      );
      expect(svc.supersedePendingOrderTxsOnCancel).toHaveBeenCalled();
      expect(svc.releaseAgentHoldOnUnpaidCancel).toHaveBeenCalled();
    });

    it('finalizePayAfterAgentAssignedPayment marks paid, starts pickup monitor anchored to now, and notifies agent', async () => {
      const svc = Object.create(OrdersService.prototype) as any;
      svc.logger = { warn: jest.fn() };
      const orderUnpaid = {
        id: 'ord-1',
        order_number: 'ORD-100',
        current_status: 'assigned_to_agent',
        assigned_agent_id: 'agent-1',
        pay_after_agent_assigned: true,
        payment_status: 'pending',
        assigned_agent: { user_id: 'agent-user-1', user: { preferred_language: 'en' } },
      };
      const orderPaid = { ...orderUnpaid, payment_status: 'paid' };
      svc.getOrderDetails = jest
        .fn()
        .mockResolvedValueOnce(orderUnpaid)
        .mockResolvedValueOnce(orderPaid);
      svc.finalizeClientOrderPayment = jest.fn().mockResolvedValue(undefined);
      svc.orderPickupMonitorService = { startMonitoring: jest.fn().mockResolvedValue(undefined) };
      svc.notificationsService = { sendAgentOrderPaidPush: jest.fn().mockResolvedValue(undefined) };

      await svc.finalizePayAfterAgentAssignedPayment(orderUnpaid, 'acc-1');
      expect(svc.finalizeClientOrderPayment).toHaveBeenCalledWith(orderUnpaid, 'acc-1', {
        skipOrderPlacedNotifications: true,
      });
      expect(svc.orderPickupMonitorService.startMonitoring).toHaveBeenCalledWith(
        'ord-1',
        expect.objectContaining({ anchorAt: expect.any(Date) })
      );
      expect(svc.notificationsService.sendAgentOrderPaidPush).toHaveBeenCalledWith(
        expect.objectContaining({ agentUserId: 'agent-user-1', orderId: 'ord-1' })
      );
    });
  });
});
