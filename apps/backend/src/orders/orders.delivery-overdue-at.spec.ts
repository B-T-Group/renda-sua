import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { GET_ORDERS } from './orders.queries';

/**
 * The client "Running late" notice reads orders.delivery_overdue_at.
 * It is selected on the existing GET /orders and GET /orders/:id queries
 * (one extra column on rows already fetched). No new filter, no new index.
 */
function loadOrdersService(): string {
  const candidates = [
    join(process.cwd(), 'apps/backend/src/orders/orders.service.ts'),
    join(process.cwd(), 'src/orders/orders.service.ts'),
    join(__dirname, 'orders.service.ts'),
  ];
  const path = candidates.find((candidate) => existsSync(candidate));
  if (!path) throw new Error('orders.service.ts not found');
  return readFileSync(path, 'utf8');
}

/** The two `query GetOrderById` strings in getOrderById (agent, then client/business). */
function getOrderByIdQueries(source: string): [string, string] {
  const marker = 'query GetOrderById';
  const first = source.indexOf(marker);
  const second = source.indexOf(marker, first + marker.length);
  if (first < 0 || second < 0) {
    throw new Error('expected two GetOrderById queries in getOrderById');
  }
  const firstEnd = source.indexOf('\n    `\n      : `', first);
  const secondEnd = source.indexOf('`;', second);
  if (firstEnd < 0 || secondEnd < 0) {
    throw new Error('could not bound GetOrderById queries');
  }
  return [source.slice(first, firstEnd), source.slice(second, secondEnd)];
}

describe('delivery_overdue_at on client order reads', () => {
  it('is returned on GET /orders (the list client screens use)', () => {
    expect(String(GET_ORDERS)).toContain('delivery_overdue_at');
  });

  it('is returned on both GET /orders/:id queries (agent and client/business)', () => {
    const [agent, owner] = getOrderByIdQueries(loadOrdersService());
    expect(agent).toContain('delivery_overdue_at');
    expect(owner).toContain('delivery_overdue_at');
  });
});
