import { describe, expect, it } from 'vitest';
import { CASH_AT_DELIVERY_ERROR_MESSAGES, translateCashAtDeliveryError } from './cashAtDeliveryErrors';
import { translateCheckoutBlocker } from './checkoutBlockerText';

describe('cash at delivery error translations', () => {
  it('translates every mapped code into French and English', () => {
    for (const [code, [en, fr]] of Object.entries(CASH_AT_DELIVERY_ERROR_MESSAGES)) {
      expect(translateCashAtDeliveryError({ error: code, message: 'English server text' }, 'fr')).toBe(fr);
      expect(translateCashAtDeliveryError({ code, message: 'English server text' }, 'en-US')).toBe(en);
      expect(fr).not.toBe(en);
    }
  });

  it('translates the pickup error in the French UI', () => {
    const err = {
      response: {
        data: {
          error: 'MERCHANT_CASH_PAYMENT_REQUIRED',
          message: 'Confirm that you have paid the merchant in cash before picking up this Cash at Delivery order.',
        },
      },
    };
    expect(translateCashAtDeliveryError(err, 'fr')).toBe(
      'Confirmez que vous avez payé le commerçant en espèces avant de récupérer cette commande.'
    );
  });

  it('includes cap amounts and leaves unrelated errors alone', () => {
    expect(
      translateCashAtDeliveryError(
        { error: 'CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED', max_order_amount: 25000, currency: 'XAF' },
        'en'
      )
    ).toContain('25,000');
    expect(translateCashAtDeliveryError({ error: 'Bad Request', message: 'x' }, 'fr')).toBeNull();
    expect(translateCashAtDeliveryError(null, 'fr')).toBeNull();
  });

  it('localizes cash at delivery checkout blockers', () => {
    for (const code of [
      'CASH_AT_DELIVERY_NO_INTERNAL_AGENT',
      'CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED',
      'CASH_AT_DELIVERY_DELIVERY_ONLY',
      'CASH_AT_DELIVERY_DIASPORA_NOT_SUPPORTED',
      'CASH_AT_DELIVERY_BLOCKED',
    ]) {
      expect(translateCheckoutBlocker(code, (key) => key)).toBe('checkoutBlockers.' + code);
    }
  });
});
