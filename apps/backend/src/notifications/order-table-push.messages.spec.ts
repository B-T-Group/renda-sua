import {
  appendTableToConfirmBody,
  buildOrderTablePushMessage,
  tableLine,
} from './order-table-push.messages';

describe('order table push copy', () => {
  it('formats the table line in EN and FR (non-breaking space before colon)', () => {
    expect(tableLine('T4', 'en')).toBe('Your table: T4');
    expect(tableLine('T4', 'fr')).toBe('Votre table\u00A0: T4');
  });

  it('appends the table to the confirm body once', () => {
    expect(
      appendTableToConfirmBody('Order 1001 confirmed. Ready in about 30 minutes.', 'Terrasse 2', 'en')
    ).toBe('Order 1001 confirmed. Ready in about 30 minutes. Your table: Terrasse 2.');
    expect(appendTableToConfirmBody('Commande 1001 confirmée', 'T4', 'fr')).toBe(
      'Commande 1001 confirmée. Votre table\u00A0: T4.'
    );
  });

  it('leaves the confirm body alone without a table', () => {
    expect(appendTableToConfirmBody('Order 1001 confirmed.', null, 'en')).toBe(
      'Order 1001 confirmed.'
    );
    expect(appendTableToConfirmBody('Order 1001 confirmed.', '  ', 'en')).toBe(
      'Order 1001 confirmed.'
    );
  });

  it('builds assigned and changed pushes', () => {
    expect(
      buildOrderTablePushMessage({ orderNumber: '1001', table: 'T4', changed: false, preferredLanguage: 'en' })
    ).toEqual({ title: 'Your table: T4', body: 'For your order 1001.' });
    expect(
      buildOrderTablePushMessage({ orderNumber: '1001', table: 'T6', changed: true, preferredLanguage: 'fr-CA' })
    ).toEqual({
      title: 'Votre table\u00A0: T6',
      body: 'La table de votre commande 1001 a changé.',
    });
  });
});
