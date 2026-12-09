import {
  clientArrivedBody,
  clientArrivedTitle,
  inAppArrivedMessage,
} from './order-arrived-push.messages';

const NBSP = '\u00A0';

describe('client arrived copy (EN)', () => {
  it('names the client in the title', () => {
    expect(
      clientArrivedTitle({ clientFirstName: 'Jean', clientLastName: 'Dupont', language: 'en' })
    ).toBe('Jean Dupont has arrived');
  });

  it('uses whichever name part exists and trims spaces', () => {
    expect(clientArrivedTitle({ clientFirstName: ' Jean ', language: 'en' })).toBe(
      'Jean has arrived'
    );
    expect(clientArrivedTitle({ clientLastName: 'Dupont', language: 'en' })).toBe(
      'Dupont has arrived'
    );
  });

  it('falls back to "Your client" when the name is missing', () => {
    expect(clientArrivedTitle({ language: 'en' })).toBe('Your client has arrived');
    expect(
      clientArrivedTitle({ clientFirstName: '  ', clientLastName: null, language: 'en' })
    ).toBe('Your client has arrived');
  });

  it('body names the table and the order', () => {
    expect(clientArrivedBody({ orderNumber: '70755812', table: 'T4', language: 'en' })).toBe(
      'Reserved for table T4 · Order #70755812'
    );
    expect(clientArrivedBody({ orderNumber: '70755812', table: 'Table 5', language: 'en' })).toBe(
      'Reserved for table 5 · Order #70755812'
    );
  });

  it('body without a table says eat-in order', () => {
    expect(clientArrivedBody({ orderNumber: '70755812', language: 'en' })).toBe(
      'Eat-in order #70755812'
    );
    expect(clientArrivedBody({ orderNumber: '70755812', table: '  ', language: 'en' })).toBe(
      'Eat-in order #70755812'
    );
  });

  it('does not double the # when the number already has one', () => {
    expect(clientArrivedBody({ orderNumber: '#123', language: 'en' })).toBe('Eat-in order #123');
  });

  it('defaults to English when the language is unknown', () => {
    expect(clientArrivedBody({ orderNumber: '1' })).toBe('Eat-in order #1');
  });
});

describe('client arrived copy (FR)', () => {
  it('names the client in a neutral title', () => {
    expect(
      clientArrivedTitle({ clientFirstName: 'Jean', clientLastName: 'Dupont', language: 'fr' })
    ).toBe('Votre client Jean Dupont est là');
    expect(clientArrivedTitle({ clientFirstName: 'Jean', language: 'fr-CA' })).toBe(
      'Votre client Jean est là'
    );
  });

  it('falls back to "Votre client" when the name is missing', () => {
    expect(clientArrivedTitle({ language: 'fr' })).toBe('Votre client est là');
  });

  it('body names the table with a non-breaking space before the colon', () => {
    expect(clientArrivedBody({ orderNumber: '70755812', table: 'T4', language: 'fr' })).toBe(
      `Table réservée${NBSP}: T4 · Commande n° 70755812`
    );
  });

  it('body without a table says commande sur place', () => {
    expect(clientArrivedBody({ orderNumber: '70755812', language: 'fr' })).toBe(
      'Commande sur place n° 70755812'
    );
  });
});

describe('in-app line', () => {
  it('joins title and body', () => {
    expect(inAppArrivedMessage('Jean Dupont has arrived', 'Eat-in order #1')).toBe(
      'Jean Dupont has arrived. Eat-in order #1'
    );
  });
});
