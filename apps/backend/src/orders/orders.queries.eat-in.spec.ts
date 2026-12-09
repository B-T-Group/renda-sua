import { print } from 'graphql';
import { GET_ORDER_BY_ID, GET_ORDERS } from './orders.queries';

/**
 * The apps read eat-in state (and "I'm here") from the order list and detail
 * responses. Without these fields the list rows and the Home card cannot tell
 * an eat-in order from a pickup, so keep them in both queries.
 */
describe('order queries expose the eat-in fields', () => {
  const FIELDS = ['eat_in', 'eat_in_unavailable', 'table_label', 'client_arrived_at'];

  it.each([
    ['GET_ORDERS', GET_ORDERS],
    ['GET_ORDER_BY_ID', GET_ORDER_BY_ID],
  ])('%s selects the eat-in fields at the order level', (_name, query) => {
    const text = typeof query === 'string' ? query : print(query as any);
    const withoutItems = text.slice(0, text.indexOf('order_items'));
    for (const field of FIELDS) {
      expect(withoutItems).toMatch(new RegExp(`\\n\\s+${field}\\n`));
    }
  });
});
