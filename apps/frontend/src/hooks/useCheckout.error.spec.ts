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
