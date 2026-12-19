import { CommissionsService } from './commissions.service';

describe('CommissionsService MoMo auto-withdraw hold until phone confirmed', () => {
  function makeService(params: {
    locationRow: Record<string, unknown> | null;
    rail: 'mobile_money' | 'stripe';
  }) {
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({
        business_locations_by_pk: params.locationRow,
      }),
    };
    const paymentRouting = {
      resolveRailForUser: jest.fn().mockResolvedValue(params.rail),
    };
    const executeGiveChangePayout = jest.fn().mockResolvedValue({});
    const svc = Object.assign(Object.create(CommissionsService.prototype), {
      hasuraSystemService: hasura,
      paymentRoutingService: paymentRouting,
      giveChangePayoutService: { executeGiveChangePayout },
    }) as CommissionsService;
    return { svc, hasura, paymentRouting, executeGiveChangePayout };
  }

  it('holds earnings in the location wallet when MoMo phone is unconfirmed even if location.phone is set', async () => {
    const { svc } = makeService({
      locationRow: {
        auto_withdraw_commissions: true,
        phone: '+237677123456',
        mobile_payment_phone: { phone_e164: '+237677123456', is_verified: false },
      },
      rail: 'mobile_money',
    });
    const res = await (svc as any).resolveAutoWithdrawEligibility({
      recipientUserId: 'user-1',
      recipientType: 'business',
      businessLocationId: 'loc-1',
    });
    expect(res).toBeNull();
  });

  it('holds earnings when mobile_payment_phone is null even if location.phone is set', async () => {
    const { svc } = makeService({
      locationRow: {
        auto_withdraw_commissions: true,
        phone: '+237677123456',
        mobile_payment_phone: null,
      },
      rail: 'mobile_money',
    });
    const res = await (svc as any).resolveAutoWithdrawEligibility({
      recipientUserId: 'user-1',
      recipientType: 'business',
      businessLocationId: 'loc-1',
    });
    expect(res).toBeNull();
  });

  it('auto-withdraws normally for an existing confirmed MoMo location', async () => {
    const { svc } = makeService({
      locationRow: {
        auto_withdraw_commissions: true,
        phone: '+237600000000',
        mobile_payment_phone: { phone_e164: '+237677123456', is_verified: true },
      },
      rail: 'mobile_money',
    });
    const res = await (svc as any).resolveAutoWithdrawEligibility({
      recipientUserId: 'user-1',
      recipientType: 'business',
      businessLocationId: 'loc-1',
    });
    expect(res).toEqual({ phone: '+237677123456', rail: 'mobile_money' });
  });

  it('keeps Stripe-rail auto-payouts unaffected when no MoMo phone is confirmed', async () => {
    const { svc } = makeService({
      locationRow: {
        auto_withdraw_commissions: true,
        phone: '+15145550100',
        mobile_payment_phone: null,
      },
      rail: 'stripe',
    });
    const res = await (svc as any).resolveAutoWithdrawEligibility({
      recipientUserId: 'user-1',
      recipientType: 'business',
      businessLocationId: 'loc-1',
    });
    expect(res).toEqual({ phone: '', rail: 'stripe' });
  });

  it('holds earnings when auto-withdraw is off even if the registry phone is verified', async () => {
    const { svc } = makeService({
      locationRow: {
        auto_withdraw_commissions: false,
        phone: '+237600000000',
        mobile_payment_phone: { phone_e164: '+237677123456', is_verified: true },
      },
      rail: 'mobile_money',
    });
    const res = await (svc as any).resolveAutoWithdrawEligibility({
      recipientUserId: 'user-1',
      recipientType: 'business',
      businessLocationId: 'loc-1',
    });
    expect(res).toBeNull();
  });

  it('pays the verified registry phone, not the location display phone', async () => {
    const { svc } = makeService({
      locationRow: {
        auto_withdraw_commissions: true,
        phone: '+237600000000',
        mobile_payment_phone: { phone_e164: '+237677123456', is_verified: true },
      },
      rail: 'mobile_money',
    });
    const res = await (svc as any).resolveAutoWithdrawEligibility({
      recipientUserId: 'user-1',
      recipientType: 'business',
      businessLocationId: 'loc-1',
    });
    expect(res).toEqual({ phone: '+237677123456', rail: 'mobile_money' });
  });

  it('does not send a commission payout while the MoMo phone is unconfirmed', async () => {
    const { svc, executeGiveChangePayout } = makeService({
      locationRow: {
        auto_withdraw_commissions: true,
        phone: '+237677123456',
        mobile_payment_phone: { phone_e164: '+237677123456', is_verified: false },
      },
      rail: 'mobile_money',
    });
    await (svc as any).tryAutoWithdrawAfterCommission({
      order: { order_number: 'ORD-HOLD' },
      recipientUserId: 'user-1',
      recipientType: 'business',
      accountId: 'acct-1',
      amount: 12500,
      currency: 'XAF',
      businessLocationId: 'loc-1',
    });
    expect(executeGiveChangePayout).not.toHaveBeenCalled();
  });

  it('auto-withdraws the credited amount to the verified registry phone', async () => {
    const { svc, executeGiveChangePayout } = makeService({
      locationRow: {
        auto_withdraw_commissions: true,
        phone: '+237600000000',
        mobile_payment_phone: { phone_e164: '+237677123456', is_verified: true },
      },
      rail: 'mobile_money',
    });
    await (svc as any).tryAutoWithdrawAfterCommission({
      order: { order_number: 'ORD-PAY' },
      recipientUserId: 'user-1',
      recipientType: 'business',
      accountId: 'acct-1',
      amount: 12500,
      currency: 'XAF',
      businessLocationId: 'loc-1',
    });
    expect(executeGiveChangePayout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 12500,
        currency: 'XAF',
        customerPhone: '+237677123456',
        accountId: 'acct-1',
      }),
      { throwOnWithdrawalFailure: false }
    );
  });
});
