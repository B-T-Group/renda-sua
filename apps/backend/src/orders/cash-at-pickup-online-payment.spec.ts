jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { HttpException } from '@nestjs/common';
import { OrdersService } from './orders.service';
import {
  CASH_AT_PICKUP_ONLINE_PAYMENT_NOT_ALLOWED,
  cashAtPickupOnlinePaymentNotAllowedError,
} from './cash-at-pickup.util';

const BUSINESS_ACTOR = {
  userId: 'biz-user',
  businessId: 'biz-1',
  locationId: 'loc-1',
};

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: 'order-1',
    order_number: 'ORD-1',
    assigned_agent_id: 'agent-1',
    fulfillment_method: 'pickup',
    payment_method: 'cash_at_pickup',
    payment_timing: 'pay_at_pickup',
    payment_source: 'cash',
    payment_status: 'pending',
    current_status: 'ready_for_pickup',
    business_id: 'biz-1',
    business_location_id: 'loc-1',
    currency: 'XAF',
    total_amount: 1500,
    client: { user_id: 'client-user', user: { email: 'c@example.com' } },
    ...overrides,
  };
}

function harness(userId = 'client-user') {
  const createTransaction = jest.fn();
  const initiatePayment = jest.fn();
  const getPending = jest.fn().mockResolvedValue(null);
  const service = Object.create(OrdersService.prototype) as OrdersService;
  Object.assign(service, {
    hasuraUserService: { getUser: jest.fn().mockResolvedValue({ id: userId }) },
    mobilePaymentsDatabaseService: {
      getPendingOrderPaymentTransactionByOrderNumber: getPending,
      createTransaction,
    },
    mobilePaymentsService: { initiatePayment },
    logger: { warn: jest.fn(), log: jest.fn(), error: jest.fn() },
  });
  jest.spyOn(service as any, 'requireActivePersona').mockImplementation(() => undefined);
  jest.spyOn(service as any, 'requireAgentRecord').mockReturnValue({ id: 'agent-1' });
  jest.spyOn(service as any, 'userOwnsOrderAsClient').mockReturnValue(true);
  jest.spyOn(service as any, 'resolveOrderMobileMoneyPhone').mockReturnValue('+237670000111');
  const getOrderDetails = jest.spyOn(service as any, 'getOrderDetails');
  return { service, createTransaction, initiatePayment, getPending, getOrderDetails };
}

async function expectCashBlocked(promise: Promise<unknown>) {
  await expect(promise).rejects.toBeInstanceOf(HttpException);
  await promise.catch((err: HttpException) => {
    expect(err.getStatus()).toBe(400);
    expect(err.getResponse()).toMatchObject({
      error: CASH_AT_PICKUP_ONLINE_PAYMENT_NOT_ALLOWED,
    });
  });
}

describe('Cash at Pickup orders cannot be paid online', () => {
  it('exposes a stable error code and message', () => {
    expect(cashAtPickupOnlinePaymentNotAllowedError()).toMatchObject({
      success: false,
      error: 'CASH_AT_PICKUP_ONLINE_PAYMENT_NOT_ALLOWED',
    });
  });

  it('rejects client pay-at-pickup Mobile Money initiation', async () => {
    const h = harness();
    h.getOrderDetails.mockResolvedValue(order());
    await expectCashBlocked(h.service.initiatePayAtPickupPayment('order-1'));
    expect(h.createTransaction).not.toHaveBeenCalled();
    expect(h.initiatePayment).not.toHaveBeenCalled();
    expect(h.getPending).not.toHaveBeenCalled();
  });

  it('rejects store-initiated pay-at-pickup Mobile Money on a cash order', async () => {
    const h = harness('biz-user');
    h.getOrderDetails.mockResolvedValue(order());
    jest.spyOn(h.service as any, 'assertActorOwnsOrder').mockImplementation(() => undefined);
    await expectCashBlocked(
      h.service.initiatePayAtPickupPayment('order-1', undefined, BUSINESS_ACTOR as any)
    );
    expect(h.createTransaction).not.toHaveBeenCalled();
  });

  it('rejects client complete-pickup, which would otherwise start the MoMo remainder', async () => {
    const h = harness();
    h.getOrderDetails.mockResolvedValue(order());
    const initiate = jest.spyOn(h.service, 'initiatePayAtPickupPayment');
    await expectCashBlocked(h.service.completeClientPickup('order-1'));
    expect(initiate).not.toHaveBeenCalled();
  });

  it('rejects retry-payment on a cash order', async () => {
    const h = harness();
    h.getOrderDetails.mockResolvedValue(
      order({ current_status: 'pending_payment', payment_timing: 'pay_now' })
    );
    await expectCashBlocked(h.service.retryOrderPayment('order-1'));
    expect(h.createTransaction).not.toHaveBeenCalled();
  });

  it('rejects retry-deposit-payment on a cash order', async () => {
    const h = harness();
    h.getOrderDetails.mockResolvedValue(
      order({
        current_status: 'pending_payment',
        deposit_amount: 500,
        deposit_status: 'pending',
        payment_source: 'mobile_payment',
      })
    );
    await expectCashBlocked(h.service.retryDepositPayment('order-1'));
    expect(h.createTransaction).not.toHaveBeenCalled();
  });

  it('rejects agent pay-at-delivery initiation on a cash order', async () => {
    const h = harness('agent-user');
    h.getOrderDetails.mockResolvedValue(
      order({ payment_timing: 'pay_at_delivery', current_status: 'out_for_delivery' })
    );
    await expectCashBlocked(h.service.initiatePayAtDeliveryPayment('order-1'));
    expect(h.createTransaction).not.toHaveBeenCalled();
  });

  it('still lets a normal pay-at-pickup order reach the Mobile Money flow', async () => {
    const h = harness();
    h.getOrderDetails.mockResolvedValue(
      order({ payment_method: 'pay_at_pickup', payment_source: 'mobile_payment' })
    );
    h.getPending.mockResolvedValue({
      id: 'tx-1',
      reference: 'ORD-1-a',
      status: 'pending',
      transaction_id: 'prov-1',
    });
    jest.spyOn(h.service as any, 'resetOrderPaymentFailure').mockResolvedValue(undefined);
    await expect(
      h.service.initiatePayAtPickupPayment('order-1', undefined, BUSINESS_ACTOR as any)
    ).resolves.toMatchObject({ message: 'Payment request already in progress' });
    expect(h.getPending).toHaveBeenCalledWith('ORD-1');
  });

  it('still lets a normal pay-at-pickup order pass the complete-pickup payment branch', async () => {
    const h = harness();
    h.getOrderDetails.mockResolvedValue(
      order({ payment_method: 'pay_at_pickup', payment_source: 'mobile_payment' })
    );
    const initiate = jest
      .spyOn(h.service, 'initiatePayAtPickupPayment')
      .mockResolvedValue({ success: true } as any);
    await expect(h.service.completeClientPickup('order-1')).resolves.toMatchObject({
      success: true,
    });
    expect(initiate).toHaveBeenCalledWith('order-1');
  });

  it('still lets a normal pay-now order retry payment', async () => {
    const h = harness();
    h.getOrderDetails.mockResolvedValue(
      order({
        payment_method: 'online',
        payment_source: 'mobile_payment',
        payment_timing: 'pay_now',
        current_status: 'pending_payment',
      })
    );
    const retry = jest
      .spyOn(h.service as any, 'retryMobileMoneyOrderPayment')
      .mockResolvedValue({ success: true });
    await expect(h.service.retryOrderPayment('order-1')).resolves.toMatchObject({
      success: true,
    });
    expect(retry).toHaveBeenCalled();
  });
});
