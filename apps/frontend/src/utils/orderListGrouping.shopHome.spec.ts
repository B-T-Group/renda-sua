import {
  CLIENT_SHOP_HOME_CLOSED_STATUSES,
  CLIENT_SHOP_HOME_ORDERS_FILTER,
} from './orderListGrouping';

describe('CLIENT_SHOP_HOME_ORDERS_FILTER', () => {
  it('keeps delivered orders and excludes only valid closed enum values', () => {
    const closed = CLIENT_SHOP_HOME_ORDERS_FILTER.current_status._nin;
    expect(closed).toEqual([...CLIENT_SHOP_HOME_CLOSED_STATUSES]);
    expect(closed).not.toContain('delivered');
    expect(closed).not.toContain('completed');
    expect(closed).toContain('complete');
    expect(closed).toContain('cancelled');
  });
});
