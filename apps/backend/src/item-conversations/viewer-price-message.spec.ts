import { viewerPriceBody } from './viewer-price-message';

describe('viewerPriceBody', () => {
  const metadata = { amount: 10700, merchantAmount: 10000, currency: 'XAF' };

  it.each([
    [
      'price_offer',
      'Offered 10,700 XAF: note 10,700 XAF',
      'Offered 10,000 XAF: note 10,700 XAF',
    ],
    [
      'price_counter',
      'Counter-offered 10,000 XAF',
      'Counter-offered 10,000 XAF',
    ],
    [
      'price_rejected',
      'Declined offer of 10,700 XAF',
      'Declined offer of 10,000 XAF',
    ],
    [
      'price_rejected',
      'Declined 10,700 XAF: too low',
      'Declined 10,000 XAF: too low',
    ],
    [
      'price_expired',
      'The offer of 10,700 XAF expired without a response.',
      'The offer of 10,000 XAF expired without a response.',
    ],
    [
      'price_expired',
      'L’offre de 10,700 XAF a expiré sans réponse.',
      'L’offre de 10,000 XAF a expiré sans réponse.',
    ],
  ])(
    'shows the merchant their own price for %s',
    (message_type, body, expected) => {
      expect(
        viewerPriceBody({ message_type, body, metadata }, 'merchant')
      ).toBe(expected);
    }
  );

  it('shows the client the buyer price', () => {
    expect(
      viewerPriceBody(
        {
          message_type: 'price_rejected',
          body: 'Declined offer of 10,000 XAF',
          metadata,
        },
        'client'
      )
    ).toBe('Declined offer of 10,700 XAF');
    expect(
      viewerPriceBody(
        {
          message_type: 'price_accepted',
          body: 'Accepted 10,000 XAF (reserved for 24 hours)',
          metadata: {
            agreedUnitPrice: 10700,
            merchantAgreedUnitPrice: 10000,
            currency: 'XAF',
          },
        },
        'merchant'
      )
    ).toBe('Accepted 10,000 XAF (reserved for 24 hours)');
  });

  it('leaves normal messages unchanged', () => {
    const body = 'Offered 10,700 XAF';
    expect(
      viewerPriceBody({ message_type: 'text', body, metadata }, 'merchant')
    ).toBe(body);
  });
});
