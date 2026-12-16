import {
  buildOrderReadyReminderCopy,
  formatReminderItemLabel,
} from './order-ready-reminder-push.messages';

const NBSP = '\u00a0';

describe('buildOrderReadyReminderCopy', () => {
  it('asks in English with the item name', () => {
    const copy = buildOrderReadyReminderCopy({
      orderNumber: 'ORD-1234',
      itemName: 'Jollof Rice',
      itemCount: 1,
      preferredLanguage: 'en',
    });
    expect(copy.title).toBe('Order ready?');
    expect(copy.body).toBe('Is order ORD-1234 of Jollof Rice ready?');
  });

  it('asks in French with and non-breaking space before ?', () => {
    const copy = buildOrderReadyReminderCopy({
      orderNumber: 'ORD-1234',
      itemName: 'Poulet DG',
      itemCount: 1,
      preferredLanguage: 'fr',
    });
    expect(copy.title).toBe(`Commande prête${NBSP}?`);
    expect(copy.body).toBe(`La commande ORD-1234 de Poulet DG est-elle prête${NBSP}?`);
    expect(copy.body).not.toMatch(/ \?/);
  });

  it('elides de before a vowel in French', () => {
    const copy = buildOrderReadyReminderCopy({
      orderNumber: 'A1',
      itemName: 'Ananas frais',
      itemCount: 1,
      preferredLanguage: 'fr',
    });
    expect(copy.body).toBe(`La commande A1 d’Ananas frais est-elle prête${NBSP}?`);
  });

  it('adds +N when the order has more than one line', () => {
    expect(
      buildOrderReadyReminderCopy({ orderNumber: 'A1', itemName: 'Pizza', itemCount: 3, preferredLanguage: 'en' }).body
    ).toBe('Is order A1 of Pizza +2 ready?');
    expect(formatReminderItemLabel('Pizza', 1)).toBe('Pizza');
    expect(formatReminderItemLabel('Pizza', 0)).toBe('Pizza');
  });

  it('drops the item clause when there is no item name', () => {
    expect(buildOrderReadyReminderCopy({ orderNumber: 'A1', itemName: '  ', preferredLanguage: 'en' }).body).toBe(
      'Is order A1 ready?'
    );
    expect(buildOrderReadyReminderCopy({ orderNumber: 'A1', itemName: null, preferredLanguage: 'fr' }).body).toBe(
      `La commande A1 est-elle prête${NBSP}?`
    );
  });

  it('truncates a very long item name', () => {
    const label = formatReminderItemLabel('x'.repeat(80), 1);
    expect(label.length).toBe(40);
    expect(label.endsWith('…')).toBe(true);
  });

  it('defaults to French when the language is unknown, like the other merchant pushes', () => {
    expect(buildOrderReadyReminderCopy({ orderNumber: 'A1', itemName: 'Riz' }).title).toBe(`Commande prête${NBSP}?`);
  });
});
