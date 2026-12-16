import {
  isMmPhoneUnconfirmedError,
  MOBILE_MONEY_PHONE_UNCONFIRMED,
  shouldOpenMmPhoneGateOnConfirmError,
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
