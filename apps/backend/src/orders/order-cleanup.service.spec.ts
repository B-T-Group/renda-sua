jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { OrderCleanupService } from './order-cleanup.service';
import {
  CANCEL_REASON_NOT_PICKED_UP_IN_TIME,
  CANCEL_REASON_PAYMENT_NOT_COMPLETED,
} from './order-cleanup.constants';

describe('OrderCleanupService', () => {
  let service: OrderCleanupService;
  let hasura: {
    executeQuery: jest.Mock;
    executeMutation: jest.Mock;
  };
  let stripeCapture: { cancelOrderPaymentIntent: jest.Mock };
  let stripeRefund: { initiateOrderRefund: jest.Mock };
  let orderQueue: {
    sendOrderCancelledMessage: jest.Mock;
    sendOrderStatusUpdatedMessage: jest.Mock;
  };
  let notifications: { sendPendingPaymentCleanupDigestPush: jest.Mock };
  let deliveryConfig: { getTimezone: jest.Mock };
  let config: { get: jest.Mock };
  let purchaseCredits: { restore: jest.Mock };

  beforeEach(() => {
    hasura = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn().mockResolvedValue({}),
    };
    stripeCapture = {
      cancelOrderPaymentIntent: jest.fn().mockResolvedValue({
        success: true,
        skipped: false,
      }),
    };
    stripeRefund = {
      initiateOrderRefund: jest.fn().mockResolvedValue({ success: true }),
    };
    orderQueue = {
      sendOrderCancelledMessage: jest.fn().mockResolvedValue(undefined),
      sendOrderStatusUpdatedMessage: jest.fn().mockResolvedValue(undefined),
    };
    notifications = {
      sendPendingPaymentCleanupDigestPush: jest
        .fn()
        .mockResolvedValue(undefined),
    };
    deliveryConfig = {
      getTimezone: jest.fn().mockResolvedValue('UTC'),
    };
    config = {
      get: jest.fn().mockReturnValue({
        cleanupEnabled: true,
        cleanupGraceHours: 24,
        cleanupBatchLimit: 100,
        storePickupCancelDays: 7,
      }),
    };
    purchaseCredits = { restore: jest.fn().mockResolvedValue(undefined) };

    service = new OrderCleanupService(
      hasura as any,
      stripeCapture as any,
      stripeRefund as any,
      orderQueue as any,
      notifications as any,
      deliveryConfig as any,
      config as any,
      purchaseCredits as any
    );
  });

  describe('cancelStalePendingPaymentOrders', () => {
    it('cancels stale pending_payment and sends one digest per party', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce({
          orders: [
            {
              id: 'o1',
              order_number: 'A1',
              current_status: 'pending_payment',
              payment_status: 'pending',
              payment_source: 'mobile_money',
              client: {
                user_id: 'client-1',
                user: { preferred_language: 'en' },
              },
              business: {
                user_id: 'biz-1',
                user: { preferred_language: 'en' },
              },
              order_items: [],
            },
            {
              id: 'o2',
              order_number: 'A2',
              current_status: 'pending_payment',
              payment_status: 'pending',
              payment_source: 'mobile_money',
              client: {
                user_id: 'client-1',
                user: { preferred_language: 'en' },
              },
              business: {
                user_id: 'biz-1',
                user: { preferred_language: 'en' },
              },
              order_items: [],
            },
          ],
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            payment_status: 'pending',
            payment_source: 'mobile_money',
          },
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            payment_status: 'pending',
            payment_source: 'mobile_money',
          },
        });
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({});
      });

      const n = await service.cancelStalePendingPaymentOrders(24, 100);
      expect(n).toBe(2);

      const cancelMutations = hasura.executeMutation.mock.calls.filter((c) =>
        String(c[0]).includes('CleanupClaimCancel')
      );
      expect(cancelMutations).toHaveLength(2);
      expect(cancelMutations[0][1].reasonId).toBe(
        CANCEL_REASON_PAYMENT_NOT_COMPLETED
      );
      expect(cancelMutations[0][1].expectedStatus).toBe('pending_payment');

      // No per-order status.updated for pending_payment (digest only)
      expect(orderQueue.sendOrderStatusUpdatedMessage).not.toHaveBeenCalled();
      expect(orderQueue.sendOrderCancelledMessage).toHaveBeenCalledTimes(2);

      expect(
        notifications.sendPendingPaymentCleanupDigestPush
      ).toHaveBeenCalledTimes(2);
      const digestCalls =
        notifications.sendPendingPaymentCleanupDigestPush.mock.calls;
      const clientDigest = digestCalls.find((c) => c[0].persona === 'client');
      const businessDigest = digestCalls.find(
        (c) => c[0].persona === 'business'
      );
      expect(clientDigest[0].orderNumbers).toEqual(['A1', 'A2']);
      expect(businessDigest[0].orderNumbers).toEqual(['A1', 'A2']);
    });

    it('excludes orders still inside payment_failed grace', async () => {
      hasura.executeQuery.mockImplementation((query: string, vars: any) => {
        expect(String(query)).toContain('payment_failed_at');
        expect(vars.paymentFailedCutoff).toBeDefined();
        return Promise.resolve({ orders: [] });
      });
      const n = await service.cancelStalePendingPaymentOrders(24, 100);
      expect(n).toBe(0);
    });

    it('no-ops when CAS claim loses payment-finalize race', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders: [
          {
            id: 'o1',
            order_number: 'A1',
            current_status: 'pending_payment',
            client: { user_id: 'c1' },
            business: { user_id: 'b1' },
            order_items: [],
          },
        ],
      });
      hasura.executeMutation.mockResolvedValueOnce({
        update_orders: { affected_rows: 0 },
      });

      const n = await service.cancelStalePendingPaymentOrders(24, 100);
      expect(n).toBe(0);
      expect(stripeCapture.cancelOrderPaymentIntent).not.toHaveBeenCalled();
      expect(stripeRefund.initiateOrderRefund).not.toHaveBeenCalled();
      expect(orderQueue.sendOrderCancelledMessage).not.toHaveBeenCalled();
      expect(
        notifications.sendPendingPaymentCleanupDigestPush
      ).not.toHaveBeenCalled();
    });

    it('reverts cancelled claim when finalization fails before payment release', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce({
          orders: [
            {
              id: 'o1',
              order_number: 'A1',
              current_status: 'pending_payment',
              payment_status: 'pending',
              payment_source: 'mobile_money',
              client: { user_id: 'c1' },
              business: { user_id: 'b1' },
              order_items: [],
            },
          ],
        })
        .mockRejectedValueOnce(new Error('payment read failed'));
      hasura.executeMutation.mockImplementation((mutation: string) => {
        const text = String(mutation);
        if (text.includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({});
      });

      await expect(service.cancelStalePendingPaymentOrders(24, 100)).rejects.toThrow(
        'payment read failed'
      );
      expect(
        hasura.executeMutation.mock.calls.some((c) =>
          String(c[0]).includes('RevertCancelledClaim')
        )
      ).toBe(true);
      const revertMutation = hasura.executeMutation.mock.calls.find((c) =>
        String(c[0]).includes('RevertCancelledClaim')
      )?.[0];
      expect(String(revertMutation)).toContain('cancelled_by: null');
      expect(orderQueue.sendOrderCancelledMessage).not.toHaveBeenCalled();
    });
  });

  describe('cancelMissedPickupOrders', () => {
    it('cancels ready_for_pickup when window + grace passed and notifies via status.updated', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce({
          orders: [
            {
              id: 'o1',
              order_number: 'R1',
              current_status: 'ready_for_pickup',
              payment_status: 'authorized',
              payment_source: 'credit_card',
              pickup_by: '2026-08-01T12:00:00.000Z',
              delivery_address: { country: 'CA' },
              client: { user_id: 'c1', user: { timezone: 'UTC' } },
              business: { user_id: 'b1' },
              order_items: [],
            },
          ],
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            payment_status: 'authorized',
            payment_source: 'credit_card',
          },
        });
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({});
      });

      jest.useFakeTimers().setSystemTime(new Date('2026-08-03T13:00:00.000Z'));
      const n = await service.cancelMissedPickupOrders(24, 100);
      jest.useRealTimers();

      expect(n).toBe(1);
      const cancel = hasura.executeMutation.mock.calls.find((c) =>
        String(c[0]).includes('CleanupClaimCancel')
      );
      expect(cancel[1].reasonId).toBe(CANCEL_REASON_NOT_PICKED_UP_IN_TIME);
      expect(cancel[1].expectedStatus).toBe('ready_for_pickup');
      const claimIdx = hasura.executeMutation.mock.calls.findIndex((c) =>
        String(c[0]).includes('CleanupClaimCancel')
      );
      const stripeCallOrder = stripeCapture.cancelOrderPaymentIntent.mock
        .invocationCallOrder[0];
      const claimCallOrder =
        hasura.executeMutation.mock.invocationCallOrder[claimIdx];
      expect(claimCallOrder).toBeLessThan(stripeCallOrder);
      expect(orderQueue.sendOrderStatusUpdatedMessage).toHaveBeenCalledWith(
        'o1',
        'ready_for_pickup',
        'cancelled',
        null
      );
      expect(stripeCapture.cancelOrderPaymentIntent).toHaveBeenCalled();
      expect(purchaseCredits.restore).toHaveBeenCalledWith('o1');
    });

    it('skips orders that are not yet stale', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders: [
          {
            id: 'o1',
            order_number: 'R1',
            current_status: 'ready_for_pickup',
            pickup_by: '2026-08-03T12:00:00.000Z',
            delivery_address: { country: 'CA' },
            client: { user: { timezone: 'UTC' } },
            order_items: [],
          },
        ],
      });

      jest.useFakeTimers().setSystemTime(new Date('2026-08-03T13:00:00.000Z'));
      const n = await service.cancelMissedPickupOrders(24, 100);
      jest.useRealTimers();

      expect(n).toBe(0);
      expect(orderQueue.sendOrderCancelledMessage).not.toHaveBeenCalled();
      expect(purchaseCredits.restore).not.toHaveBeenCalled();
    });

    it('does not cancel a late-prepped ASAP order from a stale placement promise', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders: [
          {
            id: 'o1',
            order_number: 'R1',
            current_status: 'ready_for_pickup',
            payment_status: 'authorized',
            payment_source: 'credit_card',
            promised_fulfill_by: '2026-08-01T19:30:00.000Z',
            pickup_by: '2026-08-02T20:00:00.000Z',
            delivery_address: { country: 'CA' },
            client: { user: { timezone: 'UTC' } },
            business: { user_id: 'b1' },
            order_items: [],
            failed_delivery: [],
          },
        ],
      });

      jest.useFakeTimers().setSystemTime(new Date('2026-08-03T12:00:00.000Z'));
      const n = await service.cancelMissedPickupOrders(24, 100);
      jest.useRealTimers();

      expect(n).toBe(0);
      expect(stripeCapture.cancelOrderPaymentIntent).not.toHaveBeenCalled();
    });

    it('skips store-pickup orders even when window + grace would apply', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders: [
          {
            id: 'o1',
            order_number: 'P1',
            current_status: 'ready_for_pickup',
            fulfillment_method: 'pickup',
            payment_status: 'authorized',
            payment_source: 'credit_card',
            pickup_by: '2026-08-01T12:00:00.000Z',
            delivery_address: { country: 'CA' },
            client: { user: { timezone: 'UTC' } },
            business: { user_id: 'b1' },
            order_items: [],
            failed_delivery: [],
          },
        ],
      });

      jest.useFakeTimers().setSystemTime(new Date('2026-08-03T13:00:00.000Z'));
      const n = await service.cancelMissedPickupOrders(24, 100);
      jest.useRealTimers();

      expect(n).toBe(0);
      expect(stripeCapture.cancelOrderPaymentIntent).not.toHaveBeenCalled();
      const query = String(hasura.executeQuery.mock.calls[0][0]);
      expect(query).toMatch(/fulfillment_method:\s*\{\s*_neq:\s*pickup\s*\}/);
    });
  });

  describe('cancelStaleStorePickupOrders', () => {
    it('cancels store pickup after 7 days in ready_for_pickup', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce({
          orders: [
            {
              id: 'o1',
              order_number: 'P1',
              current_status: 'ready_for_pickup',
              fulfillment_method: 'pickup',
              payment_status: 'authorized',
              payment_source: 'credit_card',
              updated_at: '2026-08-01T12:00:00.000Z',
              client: { user_id: 'c1', user: { timezone: 'UTC' } },
              business: { user_id: 'b1' },
              order_items: [],
              order_status_history: [
                {
                  status: 'ready_for_pickup',
                  created_at: '2026-08-01T12:00:00.000Z',
                },
              ],
            },
          ],
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            payment_status: 'authorized',
            payment_source: 'credit_card',
          },
        });
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({});
      });

      jest.useFakeTimers().setSystemTime(new Date('2026-08-09T13:00:00.000Z'));
      const n = await service.cancelStaleStorePickupOrders(7, 100);
      jest.useRealTimers();

      expect(n).toBe(1);
      const cancel = hasura.executeMutation.mock.calls.find((c) =>
        String(c[0]).includes('CleanupClaimCancel')
      );
      expect(cancel[1].reasonId).toBe(CANCEL_REASON_NOT_PICKED_UP_IN_TIME);
      expect(orderQueue.sendOrderStatusUpdatedMessage).toHaveBeenCalledWith(
        'o1',
        'ready_for_pickup',
        'cancelled',
        null
      );
      expect(purchaseCredits.restore).toHaveBeenCalledWith('o1');
    });

    it('releases reserved inventory atomically instead of writing reserved_quantity', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce({
          orders: [
            {
              id: 'o1',
              order_number: 'P1',
              current_status: 'ready_for_pickup',
              fulfillment_method: 'pickup',
              payment_status: 'authorized',
              payment_source: 'credit_card',
              updated_at: '2026-08-01T12:00:00.000Z',
              client: { user_id: 'c1', user: { timezone: 'UTC' } },
              business: { user_id: 'b1' },
              order_items: [
                { id: 'oi1', business_inventory_id: 'inv-1', quantity: 2 },
              ],
              order_status_history: [
                {
                  status: 'ready_for_pickup',
                  created_at: '2026-08-01T12:00:00.000Z',
                },
              ],
            },
          ],
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            payment_status: 'authorized',
            payment_source: 'credit_card',
          },
        });
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        if (String(mutation).includes('try_release_business_inventory')) {
          return Promise.resolve({
            try_release_business_inventory: [{ id: 'inv-1' }],
          });
        }
        return Promise.resolve({});
      });

      jest.useFakeTimers().setSystemTime(new Date('2026-08-09T13:00:00.000Z'));
      const n = await service.cancelStaleStorePickupOrders(7, 100);
      jest.useRealTimers();

      expect(n).toBe(1);
      const release = hasura.executeMutation.mock.calls.find((c) =>
        String(c[0]).includes('try_release_business_inventory')
      );
      expect(release?.[1]).toEqual({ inventoryId: 'inv-1', qty: 2 });
      expect(
        hasura.executeQuery.mock.calls.some((c) =>
          String(c[0]).includes('reserved_quantity')
        )
      ).toBe(false);
      expect(
        hasura.executeMutation.mock.calls.some((c) =>
          String(c[0]).includes('reserved_quantity:')
        )
      ).toBe(false);
    });

    it('does not cancel store pickup before 7 days even if window+grace elapsed', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders: [
          {
            id: 'o1',
            order_number: 'P1',
            current_status: 'ready_for_pickup',
            fulfillment_method: 'pickup',
            payment_status: 'authorized',
            payment_source: 'credit_card',
            updated_at: '2026-08-02T12:00:00.000Z',
            client: { user_id: 'c1', user: { timezone: 'UTC' } },
            business: { user_id: 'b1' },
            order_items: [],
            order_status_history: [
              {
                status: 'ready_for_pickup',
                created_at: '2026-08-02T12:00:00.000Z',
              },
            ],
          },
        ],
      });

      jest.useFakeTimers().setSystemTime(new Date('2026-08-04T13:00:00.000Z'));
      const n = await service.cancelStaleStorePickupOrders(7, 100);
      jest.useRealTimers();

      expect(n).toBe(0);
      expect(stripeCapture.cancelOrderPaymentIntent).not.toHaveBeenCalled();
    });

    it('cancels using updated_at when ready history is missing', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce({
          orders: [
            {
              id: 'o1',
              order_number: 'P1',
              current_status: 'ready_for_pickup',
              fulfillment_method: 'pickup',
              payment_status: 'authorized',
              payment_source: 'credit_card',
              updated_at: '2026-08-01T12:00:00.000Z',
              client: { user_id: 'c1', user: { timezone: 'UTC' } },
              business: { user_id: 'b1' },
              order_items: [],
              order_status_history: [],
            },
          ],
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            payment_status: 'authorized',
            payment_source: 'credit_card',
          },
        });
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({});
      });

      jest.useFakeTimers().setSystemTime(new Date('2026-08-09T13:00:00.000Z'));
      const n = await service.cancelStaleStorePickupOrders(7, 100);
      jest.useRealTimers();

      expect(n).toBe(1);
      expect(
        hasura.executeMutation.mock.calls.some((c) =>
          String(c[0]).includes('CleanupClaimCancel')
        )
      ).toBe(true);
    });

    it('does not cancel when ready time cannot be resolved', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders: [
          {
            id: 'o1',
            order_number: 'P1',
            current_status: 'ready_for_pickup',
            fulfillment_method: 'pickup',
            payment_status: 'authorized',
            payment_source: 'credit_card',
            updated_at: 'not-a-date',
            client: { user_id: 'c1', user: { timezone: 'UTC' } },
            business: { user_id: 'b1' },
            order_items: [],
            order_status_history: [{ status: 'ready_for_pickup' }],
          },
        ],
      });

      jest.useFakeTimers().setSystemTime(new Date('2026-08-09T13:00:00.000Z'));
      const n = await service.cancelStaleStorePickupOrders(7, 100);
      jest.useRealTimers();

      expect(n).toBe(0);
      expect(stripeCapture.cancelOrderPaymentIntent).not.toHaveBeenCalled();
    });

    it('queries only store-pickup ready_for_pickup rows', async () => {
      hasura.executeQuery.mockResolvedValueOnce({ orders: [] });
      await service.cancelStaleStorePickupOrders(7, 100);
      const query = String(hasura.executeQuery.mock.calls[0][0]);
      expect(query).toMatch(/current_status:\s*\{\s*_eq:\s*ready_for_pickup\s*\}/);
      expect(query).toMatch(/fulfillment_method:\s*\{\s*_eq:\s*pickup\s*\}/);
    });
  });

  describe('cancelMissedAgentPickupOrders', () => {
    const assignedOrder = {
      id: 'o1',
      order_number: 'D1',
      current_status: 'assigned_to_agent',
      payment_status: 'authorized',
      payment_source: 'credit_card',
      pickup_by: '2026-08-01T12:00:00.000Z',
      delivery_address: { country: 'CA' },
      client: { user_id: 'c1', user: { timezone: 'UTC' } },
      business: { user_id: 'b1' },
      order_items: [{ id: 'i1', business_inventory_id: 'inv1', quantity: 1 }],
    };

    function mockQueries(
      inFlight: Array<Record<string, unknown>>,
      orders = [assignedOrder],
      paymentStatus = 'authorized'
    ) {
      let inFlightCall = 0;
      hasura.executeQuery.mockImplementation((query: string) => {
        const q = String(query);
        if (q.includes('StaleWindowOrders')) return Promise.resolve({ orders });
        if (q.includes('AgentPickupInFlight')) {
          const row = inFlight[Math.min(inFlightCall, inFlight.length - 1)];
          inFlightCall += 1;
          return Promise.resolve({
            orders_by_pk: row,
            stripe_payment_transactions: row.capture_method
              ? [{ capture_method: row.capture_method }]
              : [],
          });
        }
        return Promise.resolve({
          orders_by_pk: { payment_status: paymentStatus, payment_source: 'credit_card' },
        });
      });
    }

    const notStarted = {
      payment_source: 'credit_card',
      payment_captured_at: null,
      order_holds: [{ item_settlement_completed_at: null, item_settlement_claimed_at: null }],
    };

    beforeEach(() => {
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({ update_orders: { affected_rows: 1 } });
      });
    });

    it('cancels assigned_to_agent past window + grace via the missed-pickup claim path', async () => {
      mockQueries([notStarted]);
      jest.useFakeTimers().setSystemTime(new Date('2026-08-03T13:00:00.000Z'));
      const n = await service.cancelMissedAgentPickupOrders(24, 100);
      jest.useRealTimers();

      expect(n).toBe(1);
      const cancel = hasura.executeMutation.mock.calls.find((c) =>
        String(c[0]).includes('CleanupClaimCancel')
      );
      expect(cancel[1].expectedStatus).toBe('assigned_to_agent');
      expect(cancel[1].reasonId).toBe(CANCEL_REASON_NOT_PICKED_UP_IN_TIME);
      // Stripe auth released, holds released by the Lambda via order.cancelled.
      expect(stripeCapture.cancelOrderPaymentIntent).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: 'o1' })
      );
      expect(orderQueue.sendOrderCancelledMessage).toHaveBeenCalledWith(
        'o1',
        'system',
        expect.any(String),
        'assigned_to_agent'
      );
      expect(orderQueue.sendOrderStatusUpdatedMessage).toHaveBeenCalledWith(
        'o1',
        'assigned_to_agent',
        'cancelled',
        null
      );
      expect(purchaseCredits.restore).toHaveBeenCalledWith('o1');
      // Never the failed-delivery path.
      expect(
        hasura.executeMutation.mock.calls.some((c) =>
          /CleanupClaimFail|CleanupInsertFailedDelivery/.test(String(c[0]))
        )
      ).toBe(false);
    });

    it('skips an order whose manual-capture card was taken during pickup', async () => {
      mockQueries([
        {
          ...notStarted,
          payment_captured_at: '2026-08-03T12:59:00.000Z',
          capture_method: 'manual',
        },
      ]);
      jest.useFakeTimers().setSystemTime(new Date('2026-08-03T13:00:00.000Z'));
      const n = await service.cancelMissedAgentPickupOrders(24, 100);
      jest.useRealTimers();

      expect(n).toBe(0);
      expect(
        hasura.executeMutation.mock.calls.some((c) =>
          String(c[0]).includes('CleanupClaimCancel')
        )
      ).toBe(false);
      expect(stripeCapture.cancelOrderPaymentIntent).not.toHaveBeenCalled();
    });

    it('refunds an automatic-capture card charged at checkout when the agent never picks up', async () => {
      mockQueries(
        [
          {
            ...notStarted,
            payment_captured_at: '2026-08-01T10:00:00.000Z',
            capture_method: 'automatic',
          },
        ],
        [{ ...assignedOrder, payment_status: 'paid' }],
        'paid'
      );
      jest.useFakeTimers().setSystemTime(new Date('2026-08-03T13:00:00.000Z'));
      const n = await service.cancelMissedAgentPickupOrders(24, 100);
      jest.useRealTimers();

      expect(n).toBe(1);
      expect(stripeRefund.initiateOrderRefund).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: 'o1',
          orderNumber: 'D1',
          cancellationFee: 0,
          cancelledBy: 'system',
        })
      );
      expect(orderQueue.sendOrderCancelledMessage).toHaveBeenCalled();
    });

    it('skips a captured card when no live Stripe transaction reveals the capture method', async () => {
      mockQueries([{ ...notStarted, payment_captured_at: '2026-08-03T12:59:00.000Z' }]);
      jest.useFakeTimers().setSystemTime(new Date('2026-08-03T13:00:00.000Z'));
      const n = await service.cancelMissedAgentPickupOrders(24, 100);
      jest.useRealTimers();

      expect(n).toBe(0);
      expect(stripeRefund.initiateOrderRefund).not.toHaveBeenCalled();
      expect(stripeCapture.cancelOrderPaymentIntent).not.toHaveBeenCalled();
    });

    it('reverts the claim when item settlement starts between the pre-check and the claim', async () => {
      mockQueries([
        notStarted,
        {
          ...notStarted,
          order_holds: [{ item_settlement_completed_at: null, item_settlement_claimed_at: '2026-08-03T12:59:59.000Z' }],
        },
      ]);
      jest.useFakeTimers().setSystemTime(new Date('2026-08-03T13:00:00.000Z'));
      const n = await service.cancelMissedAgentPickupOrders(24, 100);
      jest.useRealTimers();

      expect(n).toBe(0);
      expect(
        hasura.executeMutation.mock.calls.some((c) =>
          String(c[0]).includes('RevertCancelledClaim')
        )
      ).toBe(true);
      expect(stripeCapture.cancelOrderPaymentIntent).not.toHaveBeenCalled();
      expect(orderQueue.sendOrderCancelledMessage).not.toHaveBeenCalled();
    });

    it('no-ops when the CAS claim loses to a pickup', async () => {
      mockQueries([notStarted]);
      hasura.executeMutation.mockImplementation((mutation: string) =>
        Promise.resolve(
          String(mutation).includes('CleanupClaimCancel')
            ? { update_orders: { affected_rows: 0 } }
            : {}
        )
      );
      jest.useFakeTimers().setSystemTime(new Date('2026-08-03T13:00:00.000Z'));
      const n = await service.cancelMissedAgentPickupOrders(24, 100);
      jest.useRealTimers();

      expect(n).toBe(0);
      expect(stripeCapture.cancelOrderPaymentIntent).not.toHaveBeenCalled();
    });

    it('queries assigned_to_agent only, never in-delivery statuses', async () => {
      mockQueries([notStarted], []);
      await service.cancelMissedAgentPickupOrders(24, 100);
      const call = hasura.executeQuery.mock.calls.find((c) =>
        String(c[0]).includes('StaleWindowOrders')
      );
      expect(call[1].statuses).toEqual(['assigned_to_agent']);
    });
  });

  describe('in-delivery orders', () => {
    it('runDailyCleanup never claims picked_up / in_transit / out_for_delivery as failed', async () => {
      hasura.executeQuery.mockImplementation((query: string) =>
        Promise.resolve(String(query).includes('delivery_failure_reasons') ? { delivery_failure_reasons: [] } : { orders: [] })
      );
      const result = await service.runDailyCleanup();
      const statuses = hasura.executeQuery.mock.calls
        .filter((c) => String(c[0]).includes('StaleWindowOrders'))
        .flatMap((c) => c[1].statuses);
      expect(statuses).not.toEqual(
        expect.arrayContaining(['picked_up'])
      );
      expect(statuses).not.toContain('in_transit');
      expect(statuses).not.toContain('out_for_delivery');
      expect(result).toEqual(expect.objectContaining({ agentPickupCancelled: 0 }));
      expect(
        hasura.executeMutation.mock.calls.some((c) => String(c[0]).includes('current_status: failed'))
      ).toBe(false);
    });
  });

  describe('runDailyCleanup', () => {
    it('skips when disabled', async () => {
      config.get.mockReturnValue({ cleanupEnabled: false });
      const spy = jest.spyOn(service, 'cancelStalePendingPaymentOrders');
      const result = await service.runDailyCleanup();
      expect(spy).not.toHaveBeenCalled();
      expect(result.skipped).toBe(true);
    });
  });

  describe('cancelUnpaidPendingPaymentAsSystem', () => {
    it('cancels pending_payment orders', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce({
          orders_by_pk: {
            id: 'o1',
            order_number: 'A1',
            current_status: 'pending_payment',
            payment_status: 'pending',
            payment_source: 'mobile_money',
            order_items: [],
          },
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            payment_status: 'pending',
            payment_source: 'mobile_money',
          },
        });
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({});
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Timeout'
      );
      expect(result).toEqual({ cancelled: true });
    });

    it('skips when order is no longer pending_payment', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          order_number: 'A1',
          current_status: 'pending',
          payment_status: 'paid',
          payment_source: 'wallet',
          order_items: [],
        },
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Timeout'
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'status_pending',
      });
    });

    it('S-1: the unpaid auto-cancel claim is conditional on payment_status != paid', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce({
          orders_by_pk: {
            id: 'o1',
            order_number: 'A1',
            current_status: 'confirmed',
            payment_status: 'pending',
            payment_source: 'mobile_payment',
            order_items: [],
          },
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            payment_status: 'pending',
            payment_source: 'mobile_payment',
          },
        });
      // Payment lands between our pre-read and the claim: CAS matches 0 rows.
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 0 } });
        }
        return Promise.resolve({});
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Client did not pay',
        { allowConfirmedUnpaid: true, releaseInventory: true }
      );

      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'claim_lost',
      });
      const claim = hasura.executeMutation.mock.calls.find((c) =>
        String(c[0]).includes('CleanupClaimCancel')
      );
      expect(String(claim?.[0])).toContain('payment_status: { _neq: "paid" }');
      // no side effects after a lost claim: stock untouched, no payment patch
      expect(
        hasura.executeMutation.mock.calls.some((c) =>
          String(c[0]).includes('CleanupPatchPayment')
        )
      ).toBe(false);
    });

    it('cancels unpaid pending when allowPendingUnpaid is set', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce({
          orders_by_pk: {
            id: 'o1',
            order_number: 'A1',
            current_status: 'pending',
            payment_status: 'pending',
            payment_source: 'mobile_payment',
            order_items: [
              { id: 'oi1', business_inventory_id: 'inv-1', quantity: 2 },
            ],
          },
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            payment_status: 'pending',
            payment_source: 'mobile_payment',
          },
        });
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({});
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Create failed: inventory reservation error',
        { allowPendingUnpaid: true, releaseInventory: false }
      );

      expect(result).toEqual({ cancelled: true });
      expect(
        hasura.executeMutation.mock.calls.some((c) =>
          String(c[0]).includes('update_business_inventory_by_pk')
        )
      ).toBe(false);
      const claim = hasura.executeMutation.mock.calls.find((c) =>
        String(c[0]).includes('CleanupClaimCancel')
      );
      expect(claim?.[1].expectedStatus).toBe('pending');
    });

    it('does not cancel pending unless allowPendingUnpaid is set', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          order_number: 'A1',
          current_status: 'pending',
          payment_status: 'pending',
          payment_source: 'mobile_payment',
          order_items: [],
        },
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Timeout'
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'status_pending',
      });
    });

    it('skips payment_failed_grace until grace elapses', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          order_number: 'A1',
          current_status: 'pending_payment',
          payment_status: 'failed',
          payment_failed_at: new Date().toISOString(),
          payment_source: 'mobile_money',
          order_items: [],
        },
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Grace',
        { reason: 'payment_failed_grace' }
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'grace_not_elapsed',
      });
    });

    it('skips when the order row is missing', async () => {
      hasura.executeQuery.mockResolvedValueOnce({ orders_by_pk: null });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'missing',
        'Timeout'
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'not_found',
      });
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('skips already-paid pending_payment without claiming cancel', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          order_number: 'A1',
          current_status: 'pending_payment',
          payment_status: 'paid',
          payment_source: 'wallet',
          order_items: [],
        },
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Timeout'
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'already_paid',
      });
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('skips when CAS claim loses the payment-finalize race', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          order_number: 'A1',
          current_status: 'pending_payment',
          payment_status: 'pending',
          payment_source: 'mobile_money',
          order_items: [],
        },
      });
      hasura.executeMutation.mockResolvedValueOnce({
        update_orders: { affected_rows: 0 },
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Timeout'
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'claim_lost',
      });
      expect(stripeCapture.cancelOrderPaymentIntent).not.toHaveBeenCalled();
    });

    it('skips payment_failed_grace when payment is not failed', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          current_status: 'pending_payment',
          payment_status: 'pending',
          payment_failed_at: '2026-09-01T10:00:00.000Z',
          order_items: [],
        },
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Grace',
        { reason: 'payment_failed_grace' }
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'payment_not_failed',
      });
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('skips payment_failed_grace when payment_failed_at is missing', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          current_status: 'pending_payment',
          payment_status: 'failed',
          payment_failed_at: null,
          order_items: [],
        },
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Grace',
        { reason: 'payment_failed_grace' }
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'missing_payment_failed_at',
      });
    });

    it('skips payment_failed_grace when payment_failed_at is invalid', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          current_status: 'pending_payment',
          payment_status: 'failed',
          payment_failed_at: 'not-a-date',
          order_items: [],
        },
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Grace',
        { reason: 'payment_failed_grace' }
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'invalid_payment_failed_at',
      });
    });

    it('cancels after payment_failed grace has elapsed', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-09-02T10:00:00.000Z'));
      hasura.executeQuery
        .mockResolvedValueOnce({
          orders_by_pk: {
            id: 'o1',
            order_number: 'A1',
            current_status: 'pending_payment',
            payment_status: 'failed',
            payment_failed_at: '2026-09-02T06:59:00.000Z',
            payment_source: 'mobile_money',
            order_items: [],
          },
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            payment_status: 'failed',
            payment_source: 'mobile_money',
          },
        });
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({});
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Grace',
        { reason: 'payment_failed_grace' }
      );
      jest.useRealTimers();

      expect(result).toEqual({ cancelled: true });
      expect(
        hasura.executeMutation.mock.calls.some((c) =>
          String(c[0]).includes('CleanupClaimCancel')
        )
      ).toBe(true);
    });

    it('cancels a confirmed unpaid cooked-food order when allowed', async () => {
      hasura.executeQuery
        .mockResolvedValueOnce({
          orders_by_pk: {
            id: 'o1',
            order_number: 'A1',
            current_status: 'confirmed',
            payment_status: 'pending',
            payment_source: 'mobile_money',
            order_items: [],
          },
        })
        .mockResolvedValueOnce({
          orders_by_pk: {
            payment_status: 'pending',
            payment_source: 'mobile_money',
          },
        });
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({});
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Client did not pay within the allowed time after confirm',
        { allowConfirmedUnpaid: true, releaseInventory: true }
      );

      expect(result).toEqual({ cancelled: true });
      const claim = hasura.executeMutation.mock.calls.find((c) =>
        String(c[0]).includes('CleanupClaimCancel')
      );
      expect(claim?.[1].expectedStatus).toBe('confirmed');
    });

    it('does not cancel confirmed orders unless allowConfirmedUnpaid is set', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          current_status: 'confirmed',
          payment_status: 'pending',
          order_items: [],
        },
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Timeout'
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'status_confirmed',
      });
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('does not cancel a paid confirmed order even when unpaid-cancel is allowed', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          current_status: 'confirmed',
          payment_status: 'Paid',
          order_items: [],
        },
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Timeout',
        { allowConfirmedUnpaid: true }
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'already_paid',
      });
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('cancels unpaid ready_for_pickup only when allowReadyForPickupUnpaid is set', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'cash-1',
          order_number: 'C1',
          current_status: 'ready_for_pickup',
          payment_status: 'pending',
          payment_source: 'cash',
          order_items: [],
        },
      });

      const blocked = await service.cancelUnpaidPendingPaymentAsSystem(
        'cash-1',
        'Timeout'
      );
      expect(blocked).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'status_ready_for_pickup',
      });
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('does not cancel a preparing order with the confirmed-unpaid flag', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          current_status: 'preparing',
          payment_status: 'pending',
          order_items: [],
        },
      });

      const result = await service.cancelUnpaidPendingPaymentAsSystem(
        'o1',
        'Timeout',
        { allowConfirmedUnpaid: true }
      );
      expect(result).toEqual({
        cancelled: false,
        skipped: true,
        reason: 'status_preparing',
      });
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });
  });

  describe('cancelStaleCashPickupOrders', () => {
    const staleCash = {
      id: 'cash-1',
      order_number: 'CASH-1',
      current_status: 'ready_for_pickup',
      order_items: [{ business_inventory_id: 'inv-1', quantity: 2 }],
    };

    function mockCashCancelQueries(paymentStatus: string) {
      hasura.executeQuery.mockImplementation(async (query: string) => {
        if (String(query).includes('StaleCashPickupOrders')) {
          return { orders: [staleCash] };
        }
        if (String(query).includes('OrderForUnpaidCancel')) {
          return {
            orders_by_pk: {
              ...staleCash,
              payment_status: paymentStatus,
              payment_source: 'cash',
            },
          };
        }
        return {
          orders_by_pk: {
            payment_status: paymentStatus,
            payment_source: 'cash',
          },
        };
      });
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({});
      });
    }

    it('queries stale ready Cash at Pickup orders and cancels unpaid ones', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-25T12:00:00.000Z'));
      mockCashCancelQueries('pending');

      const n = await service.cancelStaleCashPickupOrders(24, 50);
      jest.useRealTimers();

      expect(n).toBe(1);
      const staleQuery = hasura.executeQuery.mock.calls.find((c) =>
        String(c[0]).includes('StaleCashPickupOrders')
      );
      expect(staleQuery?.[1]).toEqual({
        cutoff: '2026-12-24T12:00:00.000Z',
        limit: 50,
        paymentMethod: 'cash_at_pickup',
      });
      const claim = hasura.executeMutation.mock.calls.find((c) =>
        String(c[0]).includes('CleanupClaimCancel')
      );
      expect(claim?.[1].expectedStatus).toBe('ready_for_pickup');
      expect(String(claim?.[0])).toContain('payment_status: { _neq: "paid" }');
      expect(purchaseCredits.restore).toHaveBeenCalledWith('cash-1');
    });

    it('skips a stale cash order that is already paid', async () => {
      mockCashCancelQueries('paid');
      await expect(service.cancelStaleCashPickupOrders(24, 50)).resolves.toBe(0);
      expect(
        hasura.executeMutation.mock.calls.some((c) =>
          String(c[0]).includes('CleanupClaimCancel')
        )
      ).toBe(false);
    });

    it('keeps going when one stale cash cancel throws', async () => {
      hasura.executeQuery.mockImplementation(async (query: string, vars: any) => {
        if (String(query).includes('StaleCashPickupOrders')) {
          return {
            orders: [
              staleCash,
              { ...staleCash, id: 'cash-2', order_number: 'CASH-2' },
            ],
          };
        }
        if (vars?.orderId === 'cash-1') {
          throw new Error('row lock');
        }
        if (String(query).includes('OrderForUnpaidCancel')) {
          return {
            orders_by_pk: {
              ...staleCash,
              id: 'cash-2',
              payment_status: 'pending',
              payment_source: 'cash',
            },
          };
        }
        return {
          orders_by_pk: { payment_status: 'pending', payment_source: 'cash' },
        };
      });
      hasura.executeMutation.mockImplementation((mutation: string) => {
        if (String(mutation).includes('CleanupClaimCancel')) {
          return Promise.resolve({ update_orders: { affected_rows: 1 } });
        }
        return Promise.resolve({});
      });

      await expect(service.cancelStaleCashPickupOrders(24, 50)).resolves.toBe(1);
    });
  });
});

