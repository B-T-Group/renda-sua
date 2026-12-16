import { MAX_ORDERS_LIST_LIMIT, parseOrdersListLimit } from './orders-list-limit.util';

describe('parseOrdersListLimit', () => {
  it('returns undefined (full list) when missing or invalid', () => {
    expect(parseOrdersListLimit(undefined)).toBeUndefined();
    expect(parseOrdersListLimit(null)).toBeUndefined();
    expect(parseOrdersListLimit('')).toBeUndefined();
    expect(parseOrdersListLimit('abc')).toBeUndefined();
  });

  it('clamps to 1..MAX', () => {
    expect(parseOrdersListLimit('1')).toBe(1);
    expect(parseOrdersListLimit('0')).toBe(1);
    expect(parseOrdersListLimit('-5')).toBe(1);
    expect(parseOrdersListLimit('2.7')).toBe(2);
    expect(parseOrdersListLimit('9999')).toBe(MAX_ORDERS_LIST_LIMIT);
  });
});
