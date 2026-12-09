import {
  buildOrderTablePushMessage,
  inAppTableMessage,
  tableChangedTitle,
  tableCore,
  tableName,
  tableReservedTitle,
} from './order-table-push.messages';

const NBSP = '\u00A0';

describe('order table push copy', () => {
  it('drops a leading "Table" word and keeps other labels as typed', () => {
    expect(tableCore('5')).toBe('5');
    expect(tableCore('Table 5')).toBe('5');
    expect(tableCore(' table 12 ')).toBe('12');
    expect(tableCore('T3')).toBe('T3');
    expect(tableCore('Terrasse 2')).toBe('Terrasse 2');
    expect(tableCore('Table')).toBe('Table');
    expect(tableName('5', 'en')).toBe('Table 5');
    expect(tableName('Table 5', 'fr')).toBe('table 5');
  });

  it('puts the table and business in the reserved title (EN/FR)', () => {
    expect(tableReservedTitle('5', 'Chez Mama Ngo', 'en')).toBe(
      'Table 5 is reserved for you at Chez Mama Ngo'
    );
    expect(tableReservedTitle('5', 'Chez Mama Ngo', 'fr-CA')).toBe(
      'La table 5 vous est réservée chez Chez Mama Ngo'
    );
    expect(tableReservedTitle('T4', null, 'en')).toBe('Table T4 is reserved for you');
    expect(tableReservedTitle('T4', 'Unknown Business', 'fr')).toBe(
      'La table T4 vous est réservée'
    );
  });

  it('builds the changed title with a non-breaking space before the FR colon', () => {
    expect(tableChangedTitle('T3', 'Chez Mama Ngo', 'en')).toBe(
      'Your table changed: Table T3 at Chez Mama Ngo'
    );
    expect(tableChangedTitle('T3', 'Chez Mama Ngo', 'fr')).toBe(
      `Votre table a changé${NBSP}: table T3 chez Chez Mama Ngo`
    );
  });

  it('builds the assigned-after-confirm push', () => {
    expect(
      buildOrderTablePushMessage({
        orderNumber: '1001',
        table: '5',
        changed: false,
        businessName: 'Chez Mama Ngo',
        preferredLanguage: 'en',
      })
    ).toEqual({
      title: 'Table 5 is reserved for you at Chez Mama Ngo',
      body: 'For order 1001. Sit there when you arrive.',
    });
    expect(
      buildOrderTablePushMessage({
        orderNumber: '1001',
        table: '5',
        changed: false,
        businessName: 'Chez Mama Ngo',
        preferredLanguage: 'fr',
      })
    ).toEqual({
      title: 'La table 5 vous est réservée chez Chez Mama Ngo',
      body: 'Pour la commande 1001. Installez-vous à cette table à votre arrivée.',
    });
  });

  it('builds the changed push with the previous table', () => {
    expect(
      buildOrderTablePushMessage({
        orderNumber: '1001',
        table: 'T3',
        previousTable: '5',
        changed: true,
        businessName: 'Chez Mama Ngo',
        preferredLanguage: 'en',
      })
    ).toEqual({
      title: 'Your table changed: Table T3 at Chez Mama Ngo',
      body: 'Order 1001 is now at Table T3 instead of Table 5.',
    });
    expect(
      buildOrderTablePushMessage({
        orderNumber: '1001',
        table: 'T3',
        previousTable: '5',
        changed: true,
        businessName: 'Chez Mama Ngo',
        preferredLanguage: 'fr',
      })
    ).toEqual({
      title: `Votre table a changé${NBSP}: table T3 chez Chez Mama Ngo`,
      body: 'La commande 1001 est maintenant à la table T3 au lieu de la table 5.',
    });
    expect(
      buildOrderTablePushMessage({
        orderNumber: '1001',
        table: 'T3',
        changed: true,
        preferredLanguage: 'en',
      }).body
    ).toBe('Order 1001 is now at Table T3.');
  });

  it('joins title and body for the in-app feed', () => {
    expect(inAppTableMessage('Table 5 is reserved for you', 'For order 1.')).toBe(
      'Table 5 is reserved for you. For order 1.'
    );
  });

  it('never uses a straight apostrophe in FR copy', () => {
    const fr = buildOrderTablePushMessage({
      orderNumber: '1',
      table: '5',
      changed: false,
      businessName: 'X',
      preferredLanguage: 'fr',
    });
    expect(`${fr.title} ${fr.body}`).not.toContain("'");
  });
});
