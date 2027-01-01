jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../common/utils/money-alert.util', () => ({
  reportMoneyAnomaly: jest.fn(),
}));

import { HttpException } from '@nestjs/common';
import { reportMoneyAnomaly } from '../common/utils/money-alert.util';
import { OrdersService } from './orders.service';
import {
  isUniqueViolation,
  maskPhone,
  normalizeIdempotencyKey,
  requireValidRetryPhone,
  samePhone,
} from './pay-after-retry.util';

const PHONE_A = '+237650000099'; // current payer (MTN, DEV mock "stuck" number)
const PHONE_B = '+237699111222'; // new number (Orange)

function iso(secondsAgo: number): string {
  return new Date(Date.now() - secondsAgo * 1000).toISOString();
}

async function codeOf(
  p: Promise<unknown>
): Promise<{ status: number; code?: string }> {
  try {
    await p;
  } catch (e) {
    if (e instanceof HttpException) {
      const body: any = e.getResponse();
      return {
        status: e.getStatus(),
        code: typeof body === 'object' ? body.code : undefined,
      };
    }
    throw e;
  }
  throw new Error('expected rejection');
}

describe('OrdersService pay-after-agent-assigned retry (PE-439)', () => {
  let svc: any;
  let db: any;
  let mps: any;
  let hasura: any;
  let order: any;
  let processor: any;

  const baseOrder = () => ({
    id: 'order-1',
    order_number: 'ORD1',
    current_status: 'confirmed',
    payment_status: 'pending',
    pay_after_merchant_confirm: true,
    total_amount: 1500,
    currency: 'XAF',
    payer_phone: PHONE_A,
    client: {
      user_id: 'client-user',
      user: { phone_number: '+237670000000', email: 'c@x.com' },
    },
    business_location: { address: { country: 'CM' } },
  });

  const pendingTx = (overrides: any = {}) => ({
    id: 'tx-old',
    reference: 'ORD1-1-old',
    amount: 1500,
    currency: 'XAF',
    provider: 'freemopay',
    status: 'pending',
    transaction_id: 'mock-old',
    customer_phone: PHONE_A,
    created_at: iso(200),
    payment_entity: 'order',
    entity_id: 'ORD1',
    ...overrides,
  });

  beforeEach(() => {
    (reportMoneyAnomaly as jest.Mock).mockClear();
    order = baseOrder();
    db = {
      getPendingOrderPaymentTransactionByOrderNumber: jest
        .fn()
        .mockResolvedValue(null),
      getOrderTransactionByIdempotencyKey: jest.fn().mockResolvedValue(null),
      getTransactionSupersededBy: jest.fn().mockResolvedValue(null),
      countOrderRetryAttemptsSince: jest.fn().mockResolvedValue(0),
      summarizeRetryAttemptsSince: jest
        .fn()
        .mockResolvedValue({ count: 0, latestAt: null }),
      getTransactionById: jest.fn().mockResolvedValue(null),
      updateTransactionIfStatus: jest.fn().mockResolvedValue(true),
      updateTransaction: jest.fn().mockResolvedValue({}),
      listOrderTransactionsByStatus: jest.fn().mockResolvedValue([]),
      createTransaction: jest.fn().mockImplementation(async (data: any) => ({
        id: 'tx-new',
        reference: data.reference,
        status: 'pending',
        created_at: new Date().toISOString(),
        customer_phone: data.customer_phone,
      })),
    };
    mps = {
      getProviderForCountry: jest.fn().mockReturnValue('freemopay'),
      checkTransactionStatus: jest
        .fn()
        .mockResolvedValue({ status: 'pending' }),
      initiatePayment: jest
        .fn()
        .mockResolvedValue({ success: true, transactionId: 'mock-new' }),
      cancelTransaction: jest.fn().mockResolvedValue(true),
      nationalCustomerIdForMypvit: jest.fn().mockReturnValue('650000099'),
      validatePaymentRequest: jest.fn().mockResolvedValue(null),
      scheduleMockCallback: jest.fn(),
    };
    hasura = {
      getAccount: jest
        .fn()
        .mockResolvedValue({ id: 'acct-1', available_balance: 0 }),
      executeMutation: jest
        .fn()
        .mockResolvedValue({ update_orders: { affected_rows: 1 } }),
      executeQuery: jest.fn(),
    };
    processor = { processFreemopayCallback: jest.fn().mockResolvedValue({}) };
    svc = Object.create(OrdersService.prototype);
    Object.assign(svc, {
      logger: {
        log: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        debug: jest.fn(),
      },
      payAfterMomoInFlight: new Set<string>(),
      mobilePaymentsDatabaseService: db,
      mobilePaymentsService: mps,
      hasuraSystemService: hasura,
      hasuraUserService: {
        getUser: jest
          .fn()
          .mockResolvedValue({ id: 'client-user', active_persona: 'client' }),
      },
      mobilePaymentPhonesService: {
        createForUser: jest.fn().mockResolvedValue({}),
      },
      cookedFoodPickupFlow: {
        unpaidCancelSeconds: jest.fn((o?: { stockTrackedGoods?: boolean }) =>
          o?.stockTrackedGoods ? 45 * 60 : 3 * 3600
        ),
      },
      notificationsService: {
        sendDuplicatePaymentCreditedPush: jest
          .fn()
          .mockResolvedValue(undefined),
      },
      moduleRef: { get: jest.fn().mockReturnValue(processor) },
    });
    jest.spyOn(svc, 'requireActivePersona').mockImplementation(() => undefined);
    jest.spyOn(svc, 'getOrderDetails').mockImplementation(async () => order);
    jest.spyOn(svc, 'resetOrderPaymentFailure').mockResolvedValue(undefined);
    jest
      .spyOn(svc, 'finalizeOrderAfterIncomingPayment')
      .mockResolvedValue(undefined);
    jest
      .spyOn(svc, 'requireOrderDetailsByNumber')
      .mockImplementation(async () => order);
  });

  let confirmedAt: string | null;
  const retry = (opts: any = {}) => svc.retryOrderPayment('order-1', opts);

  beforeEach(() => {
    Object.assign(order, {
      current_status: 'assigned_to_agent',
      pay_after_merchant_confirm: false,
      pay_after_agent_assigned: true,
      assigned_agent_id: 'agent-1',
      payment_requested_at: iso(200),
      assigned_at: iso(200),
      payment_timing: 'pay_now',
    });
    confirmedAt = iso(200);
    hasura.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('PayAfterAgentWindowMinutes')) {
        return { application_configurations: [{ number_value: 15 }] };
      }
      if (q.includes('PayAfterRetryConfirmedAt')) {
        return {
          order_status_history: confirmedAt
            ? [{ created_at: confirmedAt }]
            : [],
        };
      }
      return {};
    });
  });

  it('sends a new request to the order payer phone when no attempt is pending', async () => {
    const res = await retry({ idempotencyKey: 'tap-1' });
    expect(res).toMatchObject({ success: true, result: 'sent' });
    expect(mps.initiatePayment).toHaveBeenCalledTimes(1);
    expect(mps.initiatePayment).toHaveBeenCalledWith(
      expect.objectContaining({ customerPhone: PHONE_A, amount: 1500 }),
      expect.any(String),
      'client-user'
    );
    expect(db.createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ idempotency_key: 'tap-1' })
    );
  });

  it('lets the client supply a phone when the initial request had none', async () => {
    order.payer_phone = null;
    order.client.user.phone_number = '';
    await expect(retry()).rejects.toThrow('Phone number is required');
    expect(mps.initiatePayment).not.toHaveBeenCalled();
    const res = await retry({ phoneNumber: PHONE_B });
    expect(res.result).toBe('sent');
    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('PersistRetryPayerPhone'),
      { id: 'order-1', phone: PHONE_B }
    );
  });

  it('reuses a recent live request instead of sending another', async () => {
    db.getPendingOrderPaymentTransactionByOrderNumber.mockResolvedValue(
      pendingTx({ created_at: iso(20) })
    );
    const res = await retry();
    expect(res.result).toBe('already_pending');
    expect(res.retry_after_seconds).toBeGreaterThan(0);
    expect(db.createTransaction).not.toHaveBeenCalled();
    expect(mps.initiatePayment).not.toHaveBeenCalled();
  });

  it('supersedes the old pending request before sending a replacement', async () => {
    db.getPendingOrderPaymentTransactionByOrderNumber.mockResolvedValue(
      pendingTx()
    );
    const res = await retry({ idempotencyKey: 'tap-2' });
    expect(res.result).toBe('resent');
    expect(db.updateTransactionIfStatus).toHaveBeenCalledWith(
      'tx-old',
      'pending',
      expect.objectContaining({
        status: 'cancelled',
        error_code: 'SUPERSEDED_BY_RETRY',
      })
    );
    expect(
      db.updateTransactionIfStatus.mock.invocationCallOrder[0]
    ).toBeLessThan(db.createTransaction.mock.invocationCallOrder[0]);
    expect(mps.initiatePayment).toHaveBeenCalledTimes(1);
  });

  it('does not send a new request if the previous one was approved', async () => {
    db.getPendingOrderPaymentTransactionByOrderNumber.mockResolvedValue(
      pendingTx()
    );
    mps.checkTransactionStatus.mockResolvedValue({ status: 'success' });
    const replay = jest
      .spyOn(svc, 'replayProviderSuccess')
      .mockResolvedValue(undefined);
    await expect(retry()).resolves.toMatchObject({ result: 'paid' });
    expect(replay).toHaveBeenCalled();
    expect(mps.initiatePayment).not.toHaveBeenCalled();
  });

  it('returns the winning attempt when the unique pending index rejects a concurrent one', async () => {
    db.createTransaction.mockRejectedValueOnce(
      new Error('Uniqueness violation')
    );
    db.getPendingOrderPaymentTransactionByOrderNumber
      .mockResolvedValueOnce(null)
      .mockResolvedValue(pendingTx({ id: 'tx-winner' }));
    await expect(retry()).resolves.toMatchObject({ result: 'already_pending' });
    expect(mps.initiatePayment).not.toHaveBeenCalled();
  });

  it('replays an idempotent tap without sending again', async () => {
    db.getOrderTransactionByIdempotencyKey.mockResolvedValue(pendingTx());
    await expect(retry({ idempotencyKey: 'tap-1' })).resolves.toMatchObject({
      idempotent_replay: true,
    });
    expect(mps.initiatePayment).not.toHaveBeenCalled();
  });

  it('rejects retries over the rate limit', async () => {
    db.countOrderRetryAttemptsSince.mockResolvedValue(5);
    expect(await codeOf(retry())).toEqual({
      status: 429,
      code: 'RETRY_RATE_LIMITED',
    });
    expect(mps.initiatePayment).not.toHaveBeenCalled();
  });

  it.each([{ payment_status: 'paid' }, { payment_status: 'authorized' }])(
    'does not charge an order with $payment_status payment',
    async (patch) => {
      Object.assign(order, patch);
      await expect(retry()).resolves.toMatchObject({ result: 'paid' });
      expect(mps.initiatePayment).not.toHaveBeenCalled();
    }
  );

  it.each(['cancelled', 'failed', 'refunded', 'complete'])(
    'rejects a %s order',
    async (status) => {
      order.current_status = status;
      await expect(retry()).rejects.toBeInstanceOf(HttpException);
      expect(mps.initiatePayment).not.toHaveBeenCalled();
    }
  );

  it.each([
    { current_status: 'pending' },
    { current_status: 'confirmed' },
    { current_status: 'ready_for_pickup' },
    { assigned_agent_id: null },
    { payment_requested_at: null },
  ])(
    'rejects payment before an agent accepted and payment was requested: %o',
    async (patch) => {
      Object.assign(order, patch);
      expect(await codeOf(retry())).toEqual({
        status: 400,
        code: 'ORDER_NOT_READY_FOR_PAYMENT',
      });
      expect(mps.initiatePayment).not.toHaveBeenCalled();
    }
  );

  it('rejects another client', async () => {
    order.client.user_id = 'someone-else';
    await expect(retry()).rejects.toMatchObject({ status: 403 });
    expect(mps.initiatePayment).not.toHaveBeenCalled();
  });

  it('rejects after the deadline without touching the existing attempt', async () => {
    order.payment_requested_at = iso(15 * 60 + 1);
    db.getPendingOrderPaymentTransactionByOrderNumber.mockResolvedValue(
      pendingTx()
    );
    expect(await codeOf(retry())).toEqual({
      status: 409,
      code: 'PAYMENT_WINDOW_EXPIRED',
    });
    expect(db.updateTransactionIfStatus).not.toHaveBeenCalled();
    expect(db.createTransaction).not.toHaveBeenCalled();
    expect(mps.initiatePayment).not.toHaveBeenCalled();
  });

  it('uses the configured payment window', async () => {
    order.payment_requested_at = iso(16 * 60);
    hasura.executeQuery.mockResolvedValue({
      application_configurations: [{ number_value: 30 }],
    });
    await expect(retry()).resolves.toMatchObject({ result: 'sent' });
  });

  it.each([
    { current_status: 'cancelled' },
    { current_status: 'ready_for_pickup', assigned_agent_id: null },
    { pay_after_agent_assigned: false, current_status: 'assigned_to_agent' },
    { payment_status: 'paid' },
  ])(
    'cancels the new attempt if the order changes before sending: %o',
    async (patch) => {
      svc.getOrderDetails
        .mockResolvedValueOnce(order)
        .mockResolvedValue({ ...order, ...patch });
      if (patch.payment_status === 'paid') {
        await expect(retry()).resolves.toMatchObject({ result: 'paid' });
      } else {
        expect(await codeOf(retry())).toEqual({
          status: 409,
          code: 'ORDER_NOT_PAYABLE',
        });
      }
      expect(db.updateTransactionIfStatus).toHaveBeenCalledWith(
        'tx-new',
        'pending',
        expect.objectContaining({
          status: 'cancelled',
          error_code: 'ORDER_SETTLED_BEFORE_SEND',
        })
      );
      expect(mps.initiatePayment).not.toHaveBeenCalled();
    }
  );

  it('cancels the new attempt if the deadline passes before sending', async () => {
    mps.validatePaymentRequest.mockImplementation(async () => {
      order.payment_requested_at = iso(16 * 60);
      return null;
    });
    // The deadline was computed at entry; move the clock past it.
    const realNow = Date.now();
    const clock = jest.spyOn(Date, 'now');
    mps.validatePaymentRequest.mockImplementation(async () => {
      clock.mockReturnValue(realNow + 16 * 60 * 1000);
      return null;
    });
    try {
      expect(await codeOf(retry())).toEqual({
        status: 409,
        code: 'PAYMENT_WINDOW_EXPIRED',
      });
      expect(mps.initiatePayment).not.toHaveBeenCalled();
    } finally {
      clock.mockRestore();
    }
  });

  describe('pay after merchant confirmation', () => {
    beforeEach(() => {
      Object.assign(order, {
        current_status: 'confirmed',
        pay_after_merchant_confirm: true,
        pay_after_agent_assigned: false,
        order_items: [{ is_cooked_food: true }],
      });
    });

    it('allows a restaurant order within its three-hour window', async () => {
      confirmedAt = iso(2 * 3600);
      await expect(retry()).resolves.toMatchObject({ result: 'sent' });
    });

    it('rejects a restaurant order after three hours', async () => {
      confirmedAt = iso(3 * 3600 + 1);
      expect(await codeOf(retry())).toEqual({
        status: 409,
        code: 'PAYMENT_WINDOW_EXPIRED',
      });
      expect(mps.initiatePayment).not.toHaveBeenCalled();
    });

    it('rejects stock-tracked goods after 45 minutes', async () => {
      order.order_items = [{ is_cooked_food: false }];
      confirmedAt = iso(46 * 60);
      expect(await codeOf(retry())).toEqual({
        status: 409,
        code: 'PAYMENT_WINDOW_EXPIRED',
      });
      expect(mps.initiatePayment).not.toHaveBeenCalled();
    });
  });
});
