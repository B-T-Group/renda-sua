import { describe, expect, it } from 'vitest';
import {
  ACTIVE_ORDERS_FILTER,
  CLOSED_GROUP_STATUSES,
  CLOSED_ORDER_GROUPS,
  closedGroupFilter,
  TERMINAL_ORDER_STATUSES,
} from './orderListGrouping';

describe('closed order groups', () => {
  it('cover exactly the terminal statuses, with no overlap', () => {
    const all = CLOSED_ORDER_GROUPS.flatMap((g) => [...CLOSED_GROUP_STATUSES[g]]);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual([...TERMINAL_ORDER_STATUSES].sort());
  });

  it('the active filter excludes every closed status and keeps refund_requested active', () => {
    const nin = ACTIVE_ORDERS_FILTER.current_status._nin as readonly string[];
    for (const g of CLOSED_ORDER_GROUPS) {
      for (const s of CLOSED_GROUP_STATUSES[g]) expect(nin).toContain(s);
    }
    expect(nin).not.toContain('refund_requested');
  });

  it('builds the status filter for a group and keeps failed apart from cancelled', () => {
    expect(closedGroupFilter('failed')).toEqual({ current_status: { _in: ['failed'] } });
    expect(closedGroupFilter('cancelled').current_status._in).not.toContain('failed');
    expect(closedGroupFilter('completed').current_status._in).toEqual(['delivered', 'complete']);
  });
});
