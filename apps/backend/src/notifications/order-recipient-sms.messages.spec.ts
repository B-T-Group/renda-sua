import {
  smsRecipientDeliveryPin,
  smsRecipientOrderCancelled,
  smsRecipientOrderPlaced,
  smsRecipientOrderReady,
} from './order-recipient-sms.messages';

describe('order recipient SMS copy', () => {
  const base = {
    orderNumber: 'ORD-99',
    businessName: 'Chez Nkoghe',
    payerName: 'Marie Obame',
    locale: 'en' as const,
  };

  it('falls back to a generic sender when the payer name is blank', () => {
    expect(
      smsRecipientOrderPlaced({ ...base, payerName: '   ', locale: 'en' })
    ).toContain('someone you know placed an order for you at Chez Nkoghe');
    expect(
      smsRecipientOrderPlaced({ ...base, payerName: null, locale: 'fr' })
    ).toContain('un proche a commandé pour vous chez Chez Nkoghe');
  });

  it('tells the recipient the payer was notified on cancel', () => {
    expect(smsRecipientOrderCancelled(base)).toContain(
      'Marie Obame has been notified'
    );
    expect(smsRecipientOrderCancelled({ ...base, locale: 'fr' })).toContain(
      'Marie Obame a été prévenu'
    );
  });

  it('sends the PIN without naming the payer', () => {
    const en = smsRecipientDeliveryPin(base, '4821');
    const fr = smsRecipientDeliveryPin({ ...base, locale: 'fr' }, '4821');

    expect(en).toContain('4821');
    expect(en).toContain('ORD-99');
    expect(en).not.toContain('Marie Obame');
    expect(fr).toContain('4821');
    expect(fr).not.toContain('Marie Obame');
  });

  it('tells a pickup recipient to collect at the store, with no pickup code', () => {
    const pickup = { ...base, fulfillmentMethod: 'pickup' };
    expect(smsRecipientOrderReady(pickup)).toBe(
      'Rendasua: order ORD-99 is ready for pickup at Chez Nkoghe. Collect it at the store.'
    );
    expect(smsRecipientOrderReady({ ...pickup, locale: 'fr' })).toBe(
      'Rendasua: commande ORD-99 prête à retirer chez Chez Nkoghe. Récupérez-la au magasin.'
    );
  });

  it('does not mention a pickup code for a delivery order that is ready', () => {
    const delivery = { ...base, fulfillmentMethod: 'delivery' };
    expect(smsRecipientOrderReady(delivery)).toBe(
      'Rendasua: order ORD-99 is ready for pickup at Chez Nkoghe.'
    );
    expect(smsRecipientOrderReady({ ...delivery, locale: 'fr' })).not.toMatch(
      /code de retrait/
    );
  });
});
