import { describe, expect, it } from 'vitest';
import {
  commissionCountryCode,
  commissionExampleCurrency,
  commissionExampleRate,
  commissionExampleText,
} from './commissionExample';

const normalize = (text: string | null) => text?.replace(/\u00a0/g, ' ');

describe('commission examples', () => {
  it('describes both pricing models in French and English', () => {
    const currency = commissionExampleCurrency('CM');
    expect(
      normalize(commissionExampleText('added_to_price', 7, currency, 'fr'))
    ).toBe(
      'Vous fixez 10 000 FCFA et recevez 10 000 FCFA. Le client voit 10 700 FCFA.'
    );
    expect(
      normalize(commissionExampleText('included_in_price', 7, currency, 'fr'))
    ).toBe(
      'Vous fixez 10 000 FCFA. Le client voit 10 000 FCFA et vous recevez 9 300 FCFA.'
    );
    expect(
      normalize(commissionExampleText('added_to_price', 7, currency, 'en'))
    ).toBe(
      'You set 10,000 FCFA and receive 10,000 FCFA. The client sees 10,700 FCFA.'
    );
    expect(
      normalize(commissionExampleText('included_in_price', 7, currency, 'en'))
    ).toBe(
      'You set 10,000 FCFA. The client sees 10,000 FCFA and you receive 9,300 FCFA.'
    );
  });

  it('uses the selected location type, configured rate and currency', () => {
    const rates = {
      itemCommissionPercent: 11,
      restaurantCommissionPercent: 6.5,
    };
    expect(commissionExampleRate(rates, true)).toBe(6.5);
    expect(commissionExampleRate(rates, false)).toBe(11);
    const currency = commissionExampleCurrency('Canada');
    expect(currency).toBe('CAD');
    expect(
      normalize(
        commissionExampleText(
          'added_to_price',
          commissionExampleRate(rates, false),
          currency,
          'fr-CA'
        )
      )
    ).toBe('Vous fixez 100 $ CA et recevez 100 $ CA. Le client voit 111 $ CA.');
    expect(
      normalize(
        commissionExampleText(
          'included_in_price',
          commissionExampleRate(rates, true),
          currency,
          'en'
        )
      )
    ).toBe(
      'You set 100 CAD. The client sees 100 CAD and you receive 93.50 CAD.'
    );
    expect(commissionCountryCode('Cameroon')).toBe('CM');
  });

  it('hides examples when the rate is unknown and supports zero commission', () => {
    expect(
      commissionExampleText('added_to_price', null, 'XAF', 'fr')
    ).toBeNull();
    expect(commissionExampleRate(null, false)).toBeNull();
    expect(
      normalize(commissionExampleText('included_in_price', 0, 'XAF', 'en'))
    ).toBe(
      'You set 10,000 FCFA. The client sees 10,000 FCFA and you receive 10,000 FCFA.'
    );
  });
});
