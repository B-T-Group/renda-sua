import { buildClientReadyPushMessage } from './order-ready-client-push.messages';

describe('buildClientReadyPushMessage', () => {
  it('pickup EN: your order is ready to collect', () => {
    expect(
      buildClientReadyPushMessage({ orderNumber: '11403387', language: 'en' })
    ).toEqual({
      title: 'Your order is ready',
      body: 'Your order 11403387 is ready to collect.',
    });
  });

  it('pickup FR uses vous-neutral copy', () => {
    expect(
      buildClientReadyPushMessage({ orderNumber: '11403387', language: 'fr' })
    ).toEqual({
      title: 'Votre commande est prête',
      body: 'Votre commande 11403387 est prête à être récupérée.',
    });
  });

  it('eat-in with a table names the table (EN)', () => {
    expect(
      buildClientReadyPushMessage({
        orderNumber: '11403387',
        language: 'en',
        eatIn: true,
        tableLabel: 'Table 6',
      })
    ).toEqual({
      title: 'Your food is ready',
      body: 'Your order 11403387 is ready. It will be served at Table 6.',
    });
  });

  it('eat-in with a table names the table (FR)', () => {
    expect(
      buildClientReadyPushMessage({
        orderNumber: '11403387',
        language: 'fr-CA',
        eatIn: true,
        tableLabel: '6',
      })
    ).toEqual({
      title: 'Votre plat est prêt',
      body: 'Votre commande 11403387 est prête. Elle sera servie à la table 6.',
    });
  });

  it('eat-in without a table says it will be served at your table', () => {
    expect(
      buildClientReadyPushMessage({
        orderNumber: '1',
        language: 'en',
        eatIn: true,
        tableLabel: '  ',
      }).body
    ).toBe('Your order 1 is ready. It will be served at your table.');
    expect(
      buildClientReadyPushMessage({
        orderNumber: '1',
        language: 'fr',
        eatIn: true,
      }).body
    ).toBe('Votre commande 1 est prête. Elle sera servie à votre table.');
  });
});
