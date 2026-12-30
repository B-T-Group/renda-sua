import fr from '../../public/locales/fr.json';
import { parseCheckoutApiError } from './useCheckout';

describe('parseCheckoutApiError', () => {
  const t = (_key: string, defaultValue: string) => defaultValue;

  it('maps MIXED_COMMISSION_PRICING_MODES to clear localized copy', () => {
    const msg = parseCheckoutApiError(
      {
        response: {
          data: {
            error: 'MIXED_COMMISSION_PRICING_MODES',
            message: 'raw backend message',
          },
        },
      },
      t
    );
    expect(msg).toContain('different pricing models');
    expect(msg).toContain('separate orders');
  });
});

describe('parseCheckoutApiError paused merchant localization', () => {
  const copy: Record<string, string> = (fr as any).checkoutBlockers;
  const t = (key: string, defaultValue: string) =>
    key.startsWith('checkoutBlockers.')
      ? copy[key.slice('checkoutBlockers.'.length)] ?? defaultValue
      : defaultValue;

  it.each([
    'MERCHANT_PAUSED',
    'MERCHANT_NOT_ACCEPTING_ORDERS',
    'INSUFFICIENT_STOCK',
  ])('translates %s from order creation and from preflight', (code) => {
    const expected = copy[code];
    expect(expected).toBeTruthy();
    expect(
      parseCheckoutApiError(
        {
          response: {
            data: { error: code, message: 'English backend message' },
          },
        },
        t
      )
    ).toBe(expected);
    expect(
      parseCheckoutApiError(
        {
          response: {
            data: {
              error: 'CHECKOUT_BLOCKED',
              blockerCode: code,
              message: 'English backend message',
            },
          },
        },
        t
      )
    ).toBe(expected);
  });
});
