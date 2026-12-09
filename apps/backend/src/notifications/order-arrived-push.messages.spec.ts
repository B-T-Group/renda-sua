import {
  clientArrivedBody,
  clientArrivedTitle,
  inAppArrivedMessage,
} from './order-arrived-push.messages';

describe('client arrived copy', () => {
  it('names the table in the title (EN)', () => {
    expect(clientArrivedTitle('T4', 'en')).toBe('Client has arrived · Table T4');
    expect(clientArrivedTitle('Table 5', 'en')).toBe('Client has arrived · Table 5');
    expect(clientArrivedTitle('5')).toBe('Client has arrived · Table 5');
  });

  it('names the table in the title (FR)', () => {
    expect(clientArrivedTitle('T4', 'fr')).toBe('Le client est arrivé · Table T4');
    expect(clientArrivedTitle('terrasse 2', 'fr-CA')).toBe(
      'Le client est arrivé · Table terrasse 2'
    );
  });

  it('drops the table part when there is none', () => {
    expect(clientArrivedTitle(null, 'en')).toBe('Client has arrived');
    expect(clientArrivedTitle('  ', 'fr')).toBe('Le client est arrivé');
  });

  it('body names the order; FR puts a non-breaking space before the colon', () => {
    expect(clientArrivedBody({ orderNumber: 'ORD-1', table: 'T4', language: 'en' })).toBe(
      'Order ORD-1: the client is at their table.'
    );
    expect(clientArrivedBody({ orderNumber: 'ORD-1', language: 'en' })).toBe(
      'Order ORD-1: the client is here.'
    );
    expect(clientArrivedBody({ orderNumber: 'ORD-1', table: 'T4', language: 'fr' })).toBe(
      'Commande ORD-1\u00A0: le client est à sa table.'
    );
    expect(clientArrivedBody({ orderNumber: 'ORD-1', language: 'fr' })).toBe(
      'Commande ORD-1\u00A0: le client est sur place.'
    );
  });

  it('joins title and body for the in-app feed', () => {
    expect(inAppArrivedMessage('Client has arrived · Table T4', 'Order ORD-1: the client is at their table.')).toBe(
      'Client has arrived · Table T4. Order ORD-1: the client is at their table.'
    );
  });
});
