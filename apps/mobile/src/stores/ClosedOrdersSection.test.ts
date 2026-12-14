import { describe, expect, it, vi } from 'vitest';
import type { BusinessOrder, OrdersPageResponse } from '../types/business/orders';
import { ClosedOrdersSection } from './ClosedOrdersSection';

const order = (id: string) => ({ id, current_status: 'delivered' }) as unknown as BusinessOrder;
const ids = (n: number, from = 1) =>
  Array.from({ length: n }, (_, i) => order(`o${from + i}`));

function pager(total: number) {
  const all = ids(total);
  return vi.fn(async ({ cursor, pageSize }: { cursor: { id: string } | null; pageSize: number }) => {
    const start = cursor ? all.findIndex((o) => o.id === cursor.id) + 1 : 0;
    const rows = all.slice(start, start + pageSize);
    const last = rows[rows.length - 1];
    const more = start + pageSize < all.length;
    return {
      success: true,
      orders: rows,
      has_more: more,
      next_cursor: more && last ? { created_at: '2026-12-13T10:00:00+00:00', id: last.id } : null,
    } as OrdersPageResponse;
  });
}

describe('ClosedOrdersSection', () => {
  it('fetches nothing until it is opened, then one page of 20', async () => {
    const fetchPage = pager(45);
    const section = new ClosedOrdersSection({ fetchPage });
    section.notifyCount(45);
    expect(fetchPage).not.toHaveBeenCalled();

    section.expand();
    await vi.waitFor(() => expect(section.loaded).toBe(true));
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith({ cursor: null, pageSize: 20 });
    expect(section.items).toHaveLength(20);
    expect(section.hasMore).toBe(true);
  });

  it('opening again, or collapsing and re-expanding, does not refetch', async () => {
    const fetchPage = pager(30);
    const section = new ClosedOrdersSection({ fetchPage });
    section.expand();
    await vi.waitFor(() => expect(section.loaded).toBe(true));
    section.collapse();
    section.expand();
    section.expand();
    await Promise.resolve();
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('Load more appends the next page without duplicates and stops at the end', async () => {
    const fetchPage = pager(45);
    const section = new ClosedOrdersSection({ fetchPage });
    section.expand();
    await vi.waitFor(() => expect(section.loaded).toBe(true));

    await Promise.all([section.loadMore(), section.loadMore()]); // double tap = one request
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(section.items).toHaveLength(40);
    await section.loadMore();
    expect(section.items).toHaveLength(45);
    expect(section.hasMore).toBe(false);
    await section.loadMore();
    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(new Set(section.items.map((o) => o.id)).size).toBe(45);
  });

  it('a closed section never refetches on count changes; it reloads when opened next', async () => {
    const fetchPage = pager(30);
    const section = new ClosedOrdersSection({ fetchPage });
    section.notifyCount(30);
    section.expand();
    await vi.waitFor(() => expect(section.loaded).toBe(true));
    section.collapse();

    section.notifyCount(31);
    section.notifyCount(32);
    expect(fetchPage).toHaveBeenCalledTimes(1);

    section.expand();
    await vi.waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(2));
  });

  it('an open section reloads the rows it has when its count changes', async () => {
    const fetchPage = pager(70);
    const section = new ClosedOrdersSection({ fetchPage });
    section.notifyCount(70);
    section.expand();
    await vi.waitFor(() => expect(section.loaded).toBe(true));
    await section.loadMore();
    await section.loadMore();
    expect(section.items).toHaveLength(60);
    fetchPage.mockClear();

    section.notifyCount(71);
    await vi.waitFor(() => expect(section.loading).toBe(false));
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith({ cursor: null, pageSize: 50 });
    expect(section.items).toHaveLength(50);
    expect(section.hasMore).toBe(true);
  });

  it('pinning (Issues chip) loads once and unpinning keeps the rows', async () => {
    const fetchPage = pager(3);
    const section = new ClosedOrdersSection({ fetchPage });
    section.setPinned(true);
    await vi.waitFor(() => expect(section.loaded).toBe(true));
    section.setPinned(false);
    section.setPinned(true);
    await Promise.resolve();
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(section.items).toHaveLength(3);
  });

  it('pull-to-refresh reloads only open, loaded sections', async () => {
    const closed = new ClosedOrdersSection({ fetchPage: pager(5) });
    await closed.refreshIfOpen();
    expect(closed.loaded).toBe(false);

    const fetchPage = pager(5);
    const open = new ClosedOrdersSection({ fetchPage });
    open.expand();
    await vi.waitFor(() => expect(open.loaded).toBe(true));
    await open.refreshIfOpen();
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('reports a failed first load and retries', async () => {
    const fetchPage = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ success: true, orders: ids(2), has_more: false, next_cursor: null });
    const section = new ClosedOrdersSection({ fetchPage });
    section.expand();
    await vi.waitFor(() => expect(section.error).toBe('offline'));
    expect(section.loaded).toBe(false);
    section.retry();
    await vi.waitFor(() => expect(section.loaded).toBe(true));
    expect(section.error).toBeNull();
    expect(section.items).toHaveLength(2);
  });
});
