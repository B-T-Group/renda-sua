import { HttpException } from '@nestjs/common';
import {
  buildOrdersCursorWhere,
  buildOrdersSummaryVariables,
  finishOrdersPage,
  ORDER_CANCELLED_STATUSES,
  ORDER_COMPLETED_STATUSES,
  ORDER_FAILED_STATUSES,
  ORDER_TERMINAL_STATUSES,
  ORDERS_PAGE_DEFAULT_SIZE,
  ORDERS_PAGE_MAX_SIZE,
  parseOrdersPage,
  readOrdersSummary,
  statusSetWhere,
} from './orders-list-page.util';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TS = '2026-12-13T20:15:30.123456+00:00';

describe('parseOrdersPage', () => {
  it('returns undefined (legacy full list) when no paging param is sent', () => {
    expect(parseOrdersPage({})).toBeUndefined();
    expect(parseOrdersPage({ page_size: '', before_id: '' })).toBeUndefined();
  });

  it('page_size alone is the first page with the default size', () => {
    expect(parseOrdersPage({ page_size: '' + 5 })).toEqual({ pageSize: 5 });
    expect(
      parseOrdersPage({ before_created_at: undefined, page_size: '0' })
    ).toEqual({ pageSize: 1 });
  });

  it('uses the default size when only a cursor is sent, and caps the size', () => {
    expect(
      parseOrdersPage({ before_created_at: TS, before_id: ID(1) })
    ).toEqual({
      pageSize: ORDERS_PAGE_DEFAULT_SIZE,
      cursor: { createdAt: TS, id: ID(1) },
    });
    expect(
      parseOrdersPage({ page_size: '5000', before_created_at: TS, before_id: ID(1) })
        ?.pageSize
    ).toBe(ORDERS_PAGE_MAX_SIZE);
  });

  it('rejects half a cursor, a bad timestamp, a bad id and a bad size', () => {
    expect(() => parseOrdersPage({ before_created_at: TS })).toThrow(HttpException);
    expect(() => parseOrdersPage({ before_id: ID(1) })).toThrow(HttpException);
    expect(() =>
      parseOrdersPage({ before_created_at: 'yesterday', before_id: ID(1) })
    ).toThrow(HttpException);
    expect(() =>
      parseOrdersPage({ before_created_at: TS, before_id: 'x; drop' })
    ).toThrow(HttpException);
    expect(() => parseOrdersPage({ page_size: 'abc' })).toThrow(HttpException);
  });
});

describe('status groups', () => {
  it('match the mobile terminal set exactly and do not overlap', () => {
    const all = [
      ...ORDER_COMPLETED_STATUSES,
      ...ORDER_CANCELLED_STATUSES,
      ...ORDER_FAILED_STATUSES,
    ];
    expect(new Set(all).size).toBe(all.length);
    expect([...ORDER_TERMINAL_STATUSES].sort()).toEqual(
      [
        'delivered',
        'complete',
        'cancelled',
        'failed',
        'refunded',
        'refund_approved_full',
        'refund_approved_partial',
        'refund_approved_replace',
        'refund_processing',
        'refund_rejected',
        'refund_failed',
      ].sort()
    );
    expect(ORDER_TERMINAL_STATUSES).not.toContain('refund_requested');
  });

  it('buildOrdersSummaryVariables AND-s the scope into each group', () => {
    const scope = { business_id: { _eq: 'b1' } };
    const vars = buildOrdersSummaryVariables(scope);
    expect(vars.active).toEqual({
      _and: [scope, { current_status: { _nin: [...ORDER_TERMINAL_STATUSES] } }],
    });
    expect(vars.completed._and).toEqual([
      scope,
      { current_status: { _in: ['delivered', 'complete'] } },
    ]);
    expect(vars.failed._and).toEqual([
      scope,
      { current_status: { _in: ['failed'] } },
    ]);
  });

  it('readOrdersSummary reads counts and tolerates gaps', () => {
    expect(
      readOrdersSummary({
        active: { aggregate: { count: 3 } },
        completed: { aggregate: { count: 41 } },
        cancelled: { aggregate: { count: 2 } },
      })
    ).toEqual({ active: 3, completed: 41, cancelled: 2, failed: 0 });
  });

  it('statusSetWhere only passes _in/_nin string lists', () => {
    expect(statusSetWhere({ current_status: { _nin: ['a', 'b'] } })).toEqual({
      current_status: { _nin: ['a', 'b'] },
    });
    expect(statusSetWhere({ current_status: 'delivered' })).toBeUndefined();
    expect(statusSetWhere({ current_status: { _eq: 'x' } })).toBeUndefined();
    expect(statusSetWhere({ current_status: { _in: [1] } })).toBeUndefined();
    expect(statusSetWhere(undefined)).toBeUndefined();
  });
});

// A tiny evaluator for the where fragments the cursor builds, so paging can be
// proven against rows with tied created_at values.
type Row = { id: string; created_at: string };
function matches(row: Row, where: any): boolean {
  if (where._or) return where._or.some((w: any) => matches(row, w));
  if (where._and) return where._and.every((w: any) => matches(row, w));
  return Object.entries(where).every(([field, cond]: [string, any]) => {
    const v = (row as any)[field];
    if ('_lt' in cond) return v < cond._lt;
    if ('_eq' in cond) return v === cond._eq;
    return false;
  });
}
const newestFirst = (a: Row, b: Row) =>
  a.created_at === b.created_at
    ? b.id.localeCompare(a.id)
    : b.created_at.localeCompare(a.created_at);

describe('keyset paging by (created_at, id)', () => {
  const rows: Row[] = [];
  // 5 distinct times; 3 pairs tie on created_at (same second, microseconds equal).
  for (let i = 1; i <= 23; i += 1) {
    rows.push({
      id: ID(i),
      created_at: `2026-12-13T10:${String(Math.floor(i / 3)).padStart(2, '0')}:00.000000+00:00`,
    });
  }

  function fetchPage(
    all: Row[],
    pageSize: number,
    cursor?: { created_at: string; id: string } | null
  ) {
    const where = buildOrdersCursorWhere(
      cursor ? { createdAt: cursor.created_at, id: cursor.id } : undefined
    );
    const visible = [...all].sort(newestFirst).filter((r) => !where || matches(r, where));
    return finishOrdersPage(visible.slice(0, pageSize + 1), pageSize);
  }

  it('walks every row exactly once, newest first, across tied timestamps', () => {
    const seen: string[] = [];
    let cursor: { created_at: string; id: string } | null = null;
    for (let guard = 0; guard < 20; guard += 1) {
      const page = fetchPage(rows, 4, cursor);
      seen.push(...page.orders.map((r) => r.id));
      if (!page.has_more) {
        expect(page.next_cursor).toBeNull();
        break;
      }
      cursor = page.next_cursor;
      expect(cursor).not.toBeNull();
    }
    expect(seen).toEqual([...rows].sort(newestFirst).map((r) => r.id));
    expect(new Set(seen).size).toBe(rows.length);
  });

  it('stays stable when a newer row arrives between pages', () => {
    const first = fetchPage(rows, 5);
    const newer: Row = { id: ID(99), created_at: '2026-12-13T23:00:00.000000+00:00' };
    const second = fetchPage([...rows, newer], 5, first.next_cursor);
    const expected = [...rows].sort(newestFirst).slice(5, 10).map((r) => r.id);
    expect(second.orders.map((r) => r.id)).toEqual(expected);
  });

  it('has no next cursor when the last page is exactly full', () => {
    const page = fetchPage(rows.slice(0, 4), 4);
    expect(page.orders).toHaveLength(4);
    expect(page.has_more).toBe(false);
    expect(page.next_cursor).toBeNull();
  });

  it('passes the created_at string back verbatim (microseconds kept)', () => {
    const page = finishOrdersPage(
      [
        { id: ID(2), created_at: TS },
        { id: ID(1), created_at: '2026-12-13T20:15:30.123455+00:00' },
      ],
      1
    );
    expect(page.next_cursor).toEqual({ created_at: TS, id: ID(2) });
  });
});
