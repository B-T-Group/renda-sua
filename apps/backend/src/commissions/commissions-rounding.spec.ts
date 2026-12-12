jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../accounts/accounts.service', () => ({
  AccountsService: class AccountsService {},
}));
jest.mock('../mobile-payments/give-change-payout.service', () => ({
  GiveChangePayoutService: class GiveChangePayoutService {},
}));
jest.mock('../stripe-payments/payment-routing.service', () => ({
  PaymentRoutingService: class PaymentRoutingService {},
}));
jest.mock('../stripe-payments/stripe-payout.service', () => ({
  StripePayoutService: class StripePayoutService {},
}));
jest.mock('../stripe-auto-payout/stripe-auto-payout.service', () => ({
  StripeAutoPayoutService: class StripeAutoPayoutService {},
}));
jest.mock('../launch-promo/launch-promo.service', () => ({
  LaunchPromoService: class LaunchPromoService {},
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));

import { CommissionsService } from './commissions.service';

const config = {
  rendasuaItemCommissionPercentage: 12,
  unverifiedAgentBaseDeliveryCommission: 80,
  verifiedAgentBaseDeliveryCommission: 80,
  unverifiedAgentPerKmDeliveryCommission: 80,
  verifiedAgentPerKmDeliveryCommission: 80,
};

function service(extra: { accounts?: any; autoPayout?: any; giveChange?: any } = {}) {
  const hasura = {
    getAccount: jest.fn().mockResolvedValue({ id: 'acct-1' }),
    executeQuery: jest.fn().mockResolvedValue({ account_transactions: [] }),
    executeMutation: jest.fn().mockResolvedValue({}),
  };
  const svc = new CommissionsService(
    (extra.accounts ?? {}) as any,
    hasura as any,
    (extra.giveChange ?? {}) as any,
    { sendWalletCreditPush: jest.fn() } as any,
    {} as any,
    {} as any,
    {} as any,
    undefined,
    extra.autoPayout
  );
  return { svc: svc as any, hasura };
}

describe('commission rounding', () => {
  it('rounds the merchant share half-up and gives the platform the exact remainder', () => {
    const { svc } = service();
    // 6.72 CAD at 12%: merchant 5.9136 -> 5.91, platform 0.81 (5.91 + 0.81 = 6.72)
    expect(svc.calculateOrderSubtotalBreakdown(6.72, 12, 'CAD')).toEqual({
      business: 5.91,
      rendasua: 0.81,
    });
    // 8.95 CAD at 12%: merchant 7.876 -> 7.88, platform 1.07
    expect(svc.calculateOrderSubtotalBreakdown(8.95, 12, 'CAD')).toEqual({
      business: 7.88,
      rendasua: 1.07,
    });
  });

  it('keeps every XAF share whole and the totals equal to the subtotal / fee', () => {
    const { svc } = service();
    const sub = svc.calculateOrderSubtotalBreakdown(1234, 7, 'XAF');
    expect(Number.isInteger(sub.business)).toBe(true);
    expect(sub.business + sub.rendasua).toBe(1234);
    const fee = svc.calculateBaseDeliveryFeeCommissions(1234, true, config, [], false, 'XAF');
    expect(fee).toEqual({ agent: 987, partner: 0, rendasua: 247 });
    const perKm = svc.calculatePerKmDeliveryFeeCommissions(333, false, config, [], 'XAF');
    expect(perKm.agent + perKm.rendasua).toBe(333);
    expect(Number.isInteger(perKm.agent)).toBe(true);
  });

  it('splits partners from the rounded platform total so nothing is created or lost', () => {
    const { svc } = service();
    const partners = [
      { user_id: 'p1', item_commission: 33.33 },
      { user_id: 'p2', item_commission: 10 },
    ];
    const split = svc.splitItemSubtotal(19.99, 12, partners, 'CAD');
    const partnerSum = split.partnerShares.reduce((s: number, p: any) => s + Math.round(p.amount * 100), 0);
    expect(Math.round(split.business * 100) + partnerSum + Math.round(split.rendasua * 100)).toBe(1999);
    const item = svc.calculateItemCommission(19.99, 12, partners, 'CAD');
    expect(item.rendasua).toBe(split.rendasua);
    expect(item.partner).toBe(split.partner);
  });

  it('first-order promo: agent gets fee minus rounded partner cut', () => {
    const { svc } = service();
    const out = svc.calculateBaseDeliveryFeeCommissions(
      3.99, false, config, [{ user_id: 'p', base_delivery_fee_commission: 3 }], true, 'CAD'
    );
    expect(out).toEqual({ agent: 3.87, partner: 0.12, rendasua: 0 });
  });

  it('credits the rounded amount and auto-pays exactly the credited amount (5.9136 -> 5.91)', async () => {
    const registerTransaction = jest.fn().mockResolvedValue({ success: true, transactionId: 'tx-1' });
    const { svc } = service({ accounts: { registerTransaction } });
    const auto = jest.spyOn(svc, 'tryAutoWithdrawAfterCommission').mockResolvedValue(undefined);
    jest.spyOn(svc, 'auditCommissionPayout').mockResolvedValue(undefined);
    await svc.payCommission({ id: 'o1', order_number: 'ORD-1' }, 'u1', 'business', 'order_subtotal', 5.9136, 'CAD', undefined, 'loc-1');
    expect(registerTransaction).toHaveBeenCalledWith(expect.objectContaining({ amount: 5.91 }));
    expect(auto).toHaveBeenCalledWith(expect.objectContaining({ amount: 5.91 }));
  });

  it('skips a credit that rounds to zero', async () => {
    const registerTransaction = jest.fn();
    const { svc } = service({ accounts: { registerTransaction } });
    await svc.payCommission({ id: 'o1', order_number: 'ORD-1' }, 'u1', 'business', 'order_subtotal', 0.004, 'CAD');
    await svc.payCommission({ id: 'o1', order_number: 'ORD-1' }, 'u1', 'agent', 'base_delivery_fee', 0.4, 'XAF');
    expect(registerTransaction).not.toHaveBeenCalled();
  });

  it('agent Stripe auto-withdraw still pays only the credit (no sweep of a personal wallet)', async () => {
    const sweepAccount = jest.fn();
    const executePayout = jest.fn().mockResolvedValue({ success: true });
    const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn() };
    const svc: any = new CommissionsService({} as any, hasura as any, {} as any, {} as any, {} as any,
      { executePayout } as any, {} as any, undefined, { sweepAccount } as any);
    await svc.payoutStripeCommission({
      order: { order_number: 'ORD-A' }, recipientUserId: 'agent-1', recipientType: 'agent',
      accountId: 'acct-a', amount: 3.2, currency: 'CAD',
    });
    expect(sweepAccount).not.toHaveBeenCalled();
    expect(executePayout).toHaveBeenCalledWith(expect.objectContaining({ amount: 3.2, accountId: 'acct-a' }), { throwOnFailure: false });
  });

  it('Stripe auto-withdraw sweeps the wallet through StripeAutoPayoutService', async () => {
    const sweepAccount = jest.fn().mockResolvedValue({ status: 'paid', amount: 12.5 });
    const { svc } = service({ autoPayout: { sweepAccount } });
    await svc.payoutStripeCommission({
      order: { order_number: 'ORD-9' }, recipientUserId: 'u1', recipientType: 'business',
      accountId: 'acct-1', amount: 5.91, currency: 'CAD',
    });
    expect(sweepAccount).toHaveBeenCalledWith(
      { accountId: 'acct-1', userId: 'u1', currency: 'CAD', orderNumber: 'ORD-9' },
      'commission'
    );
  });

  it('MoMo auto-withdraw still pays the (whole XAF) credit only', async () => {
    const executeGiveChangePayout = jest.fn().mockResolvedValue({});
    const { svc } = service({ giveChange: { executeGiveChangePayout } });
    jest.spyOn(svc, 'resolveAutoWithdrawEligibility').mockResolvedValue({ phone: '+237600000000', rail: 'mobile_money' });
    await svc.tryAutoWithdrawAfterCommission({
      order: { order_number: 'ORD-2' }, recipientUserId: 'u1', recipientType: 'business',
      accountId: 'acct-1', amount: 988, currency: 'XAF', businessLocationId: 'loc',
    });
    expect(executeGiveChangePayout).toHaveBeenCalledWith(expect.objectContaining({ amount: 988, currency: 'XAF' }), expect.anything());
  });
});
