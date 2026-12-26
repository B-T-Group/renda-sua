import {
  isMmPhoneUnconfirmedError,
  MOBILE_MONEY_PHONE_UNCONFIRMED,
  shouldOpenMmPhoneGateOnConfirmError,
  isCashOrderForMmPhoneGate,
  orderNeedsMmPhoneBeforeConfirm,
} from './orderMmPhoneGate';

describe('orderNeedsMmPhoneBeforeConfirm', () => {
  it('never requires phone on Stripe rail', () => {
    expect(
      orderNeedsMmPhoneBeforeConfirm(
        { business_location: { mobile_payment_phone: null } },
        true,
        false
      )
    ).toBe(false);
  });

  it('requires phone on MoMo when unverified or missing', () => {
    expect(
      orderNeedsMmPhoneBeforeConfirm(
        { business_location: { mobile_payment_phone: { is_verified: false } } },
        false,
        true
      )
    ).toBe(true);
    expect(
      orderNeedsMmPhoneBeforeConfirm(
        { business_location: { mobile_payment_phone: null } },
        false,
        true
      )
    ).toBe(true);
    expect(orderNeedsMmPhoneBeforeConfirm({}, false, true)).toBe(true);
    expect(
      orderNeedsMmPhoneBeforeConfirm(
        { business_location: { mobile_payment_phone: {} } },
        false,
        true
      )
    ).toBe(true);
  });

  it('does not require phone when verified', () => {
    expect(
      orderNeedsMmPhoneBeforeConfirm(
        { business_location: { mobile_payment_phone: { is_verified: true } } },
        false,
        true
      )
    ).toBe(false);
  });
});

describe('isMmPhoneUnconfirmedError', () => {
  it('detects code and message', () => {
    expect(
      isMmPhoneUnconfirmedError({ code: MOBILE_MONEY_PHONE_UNCONFIRMED })
    ).toBe(true);
    expect(
      isMmPhoneUnconfirmedError({
        message: `Failed: ${MOBILE_MONEY_PHONE_UNCONFIRMED}`,
      })
    ).toBe(true);
    expect(isMmPhoneUnconfirmedError({ message: 'other' })).toBe(false);
    expect(isMmPhoneUnconfirmedError(null)).toBe(false);
    expect(
      isMmPhoneUnconfirmedError('MOBILE_MONEY_PHONE_UNCONFIRMED')
    ).toBe(false);
  });
});

describe('orderNeedsMmPhoneBeforeConfirm with an unknown rail', () => {
  const unverified = {
    business_location: { mobile_payment_phone: { is_verified: false } },
  };

  it('does not ask to confirm a Mobile Money number while the rail is unknown', () => {
    // Stripe-rail merchants have no verified payout phone; treating a loading
    // or failed rail lookup as Mobile Money showed them this prompt.
    expect(orderNeedsMmPhoneBeforeConfirm(unverified, false, false)).toBe(false);
    expect(orderNeedsMmPhoneBeforeConfirm({}, false, false)).toBe(false);
  });

  it('still asks a known Mobile Money merchant whose number is not verified', () => {
    expect(orderNeedsMmPhoneBeforeConfirm(unverified, false, true)).toBe(true);
  });
});

describe('shouldOpenMmPhoneGateOnConfirmError', () => {
  const err = { code: MOBILE_MONEY_PHONE_UNCONFIRMED };

  it('never opens the Mobile Money prompt for a Stripe-rail merchant', () => {
    expect(shouldOpenMmPhoneGateOnConfirmError(err, true)).toBe(false);
  });

  it('opens it for a Mobile Money merchant when the API says the number is unconfirmed', () => {
    expect(shouldOpenMmPhoneGateOnConfirmError(err, false)).toBe(true);
    expect(
      shouldOpenMmPhoneGateOnConfirmError({ message: 'other' }, false)
    ).toBe(false);
  });
});

describe('cash orders skip the Mobile Money phone prompt', () => {
  const unverified = {
    business_location: { mobile_payment_phone: { is_verified: false } },
  };

  it('does not ask for a Mobile Money number on a Cash at Pickup order', () => {
    expect(
      orderNeedsMmPhoneBeforeConfirm(
        { ...unverified, payment_method: 'cash_at_pickup' },
        false,
        true
      )
    ).toBe(false);
    expect(
      orderNeedsMmPhoneBeforeConfirm(
        { ...unverified, payment_source: 'cash' },
        false,
        true
      )
    ).toBe(false);
    expect(isCashOrderForMmPhoneGate({ payment_method: 'CASH_AT_PICKUP' })).toBe(true);
  });

  it('still asks on online, pay on delivery and pay at pickup orders', () => {
    for (const payment_method of ['online', 'pay_on_delivery', 'pay_at_pickup', null]) {
      expect(
        orderNeedsMmPhoneBeforeConfirm(
          { ...unverified, payment_method, payment_source: 'mobile_payment' },
          false,
          true
        )
      ).toBe(true);
    }
    expect(isCashOrderForMmPhoneGate(null)).toBe(false);
  });

  it('does not open the prompt from a confirm error on a cash order', () => {
    const err = { code: MOBILE_MONEY_PHONE_UNCONFIRMED };
    expect(
      shouldOpenMmPhoneGateOnConfirmError(err, false, {
        payment_method: 'cash_at_pickup',
      })
    ).toBe(false);
    expect(
      shouldOpenMmPhoneGateOnConfirmError(err, false, { payment_method: 'online' })
    ).toBe(true);
  });
});
