import { makeAutoObservable, observable, runInAction } from 'mobx';
import type {
  BusinessOrder,
  OrdersPageCursor,
  OrdersPageResponse,
} from '../types/business/orders';
import { CLOSED_ORDERS_PAGE_SIZE } from '../utils/ordersPageQuery';

export interface ClosedOrdersSectionDeps {
  fetchPage: (args: {
    cursor: OrdersPageCursor | null;
    pageSize: number;
  }) => Promise<OrdersPageResponse>;
}

/** The backend caps a page at 50; a reload of loaded rows never asks for more. */
const MAX_RELOAD_SIZE = 50;

function mergeById(current: BusinessOrder[], next: BusinessOrder[]): BusinessOrder[] {
  const seen = new Set(current.map((o) => o.id));
  return [...current, ...next.filter((o) => !seen.has(o.id))];
}

/**
 * One closed-orders group (completed, cancelled or failed): nothing is fetched
 * until the section is opened (or pinned open, for the Issues chip), then one
 * page of 20, then "Load more". While open it reloads the rows it already has
 * when the group's count changes; while closed it only remembers that it is stale.
 */
export class ClosedOrdersSection {
  items: BusinessOrder[] = [];
  hasMore = false;
  loaded = false;
  /** First page or reload in flight. */
  loading = false;
  loadingMore = false;
  error: string | null = null;
  expanded = false;
  /** Held open by something other than the toggle (the Issues chip for failed orders). */
  pinned = false;

  private runtime = {
    cursor: null as OrdersPageCursor | null,
    generation: 0,
    stale: false,
    lastCount: null as number | null,
    requests: 0,
  };

  constructor(private readonly deps: ClosedOrdersSectionDeps) {
    makeAutoObservable(
      this,
      { items: observable.ref, runtime: false, deps: false } as never,
      { autoBind: true }
    );
  }

  get isOpen(): boolean {
    return this.expanded || this.pinned;
  }

  get requestCount(): number {
    return this.runtime.requests;
  }

  toggle(): void {
    if (this.expanded) this.collapse();
    else this.expand();
  }

  expand(): void {
    this.expanded = true;
    this.loadIfNeeded();
  }

  collapse(): void {
    this.expanded = false;
  }

  setPinned(pinned: boolean): void {
    this.pinned = pinned;
    if (pinned) this.loadIfNeeded();
  }

  /** The group's total from the summary. A change reloads an open section, marks a closed one stale. */
  notifyCount(count: number): void {
    const r = this.runtime;
    const changed = r.lastCount !== null && r.lastCount !== count;
    r.lastCount = count;
    if (!this.loaded || !changed) return;
    if (this.isOpen) void this.reload();
    else r.stale = true;
  }

  /** Pull-to-refresh: reload what is on screen, nothing else. */
  refreshIfOpen(): Promise<void> {
    return this.isOpen && this.loaded ? this.reload() : Promise.resolve();
  }

  async loadMore(): Promise<void> {
    const r = this.runtime;
    if (!this.hasMore || this.loadingMore || this.loading || !r.cursor) return;
    const generation = r.generation;
    runInAction(() => {
      this.loadingMore = true;
      this.error = null;
    });
    r.requests += 1;
    try {
      const page = await this.deps.fetchPage({
        cursor: r.cursor,
        pageSize: CLOSED_ORDERS_PAGE_SIZE,
      });
      if (generation !== r.generation) return;
      runInAction(() => {
        this.items = mergeById(this.items, page.orders ?? []);
        this.hasMore = !!page.has_more;
        r.cursor = page.next_cursor ?? null;
      });
    } catch (e) {
      if (generation !== r.generation) return;
      runInAction(() => {
        this.error = e instanceof Error ? e.message : 'Failed to load orders';
      });
    } finally {
      runInAction(() => {
        this.loadingMore = false;
      });
    }
  }

  /** Retry after a failed first load. */
  retry(): void {
    void this.reload();
  }

  reset(): void {
    const r = this.runtime;
    r.generation += 1;
    r.cursor = null;
    r.stale = false;
    r.lastCount = null;
    this.items = [];
    this.hasMore = false;
    this.loaded = false;
    this.loading = false;
    this.loadingMore = false;
    this.error = null;
    this.expanded = false;
    this.pinned = false;
  }

  private loadIfNeeded(): void {
    if (this.loading) return;
    if (!this.loaded || this.runtime.stale) void this.reload();
  }

  /** Reload from the top, covering as many rows as are loaded now (at least one page). */
  private async reload(): Promise<void> {
    const r = this.runtime;
    const generation = (r.generation += 1);
    const pageSize = Math.min(
      MAX_RELOAD_SIZE,
      Math.max(CLOSED_ORDERS_PAGE_SIZE, this.items.length)
    );
    runInAction(() => {
      this.loading = true;
      this.loadingMore = false;
      this.error = null;
    });
    r.requests += 1;
    try {
      const page = await this.deps.fetchPage({ cursor: null, pageSize });
      if (generation !== r.generation) return;
      runInAction(() => {
        this.items = page.orders ?? [];
        this.hasMore = !!page.has_more;
        r.cursor = page.next_cursor ?? null;
        this.loaded = true;
        r.stale = false;
      });
    } catch (e) {
      if (generation !== r.generation) return;
      runInAction(() => {
        this.error = e instanceof Error ? e.message : 'Failed to load orders';
      });
    } finally {
      if (generation === r.generation) {
        runInAction(() => {
          this.loading = false;
        });
      }
    }
  }
}
