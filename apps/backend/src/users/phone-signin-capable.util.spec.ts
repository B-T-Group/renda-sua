import { isPhoneSigninCapable } from './phone-signin-capable.util';

describe('isPhoneSigninCapable', () => {
  const phone = '+237677001122';
  it.each([
    ['no phone', { phone_number: null, phone_number_verified: true }, {}, false],
    ['verified phone', { phone_number: phone, phone_number_verified: true }, {}, true],
    ['legacy unconfirmed phone', { phone_number: phone, phone_number_verified: false, phone_signin_legacy: true }, {}, true],
    ['new unconfirmed phone', { phone_number: phone, phone_number_verified: false, phone_signin_legacy: false }, {}, false],
    ['verified by this auth session', { phone_number: phone, phone_number_verified: false }, { phone_number_verified: true }, true],
  ])('%s', (_n, user, flags, expected) => {
    expect(isPhoneSigninCapable(user as any, flags as any)).toBe(expected);
  });
});
