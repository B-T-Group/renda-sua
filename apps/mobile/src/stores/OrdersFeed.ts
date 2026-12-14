import { makeAutoObservable, observable, reaction, runInAction } from 'mobx';
import type { BusinessOrder, OrdersSummary } from '../types/business/orders';

export interface OrdersFeedDeps {
  /** The orders this feed keeps fresh (for example the non-terminal ones). */
  fetchOrders: () => Promise<BusinessOrder[]>;
  /** Optional counts; only fetched while a screen asked for them. */
  fetchSummary?: () => Promise<OrdersSummary>;
  /** Quiet period that turns a burst of events into one request. */
  debounceMs?: number;
  /** A burst never delays the refresh longer than this. */
  maxWaitMs?: number;
  /** Younger data is reused when a screen gains focus or the app resumes. */
  staleMs?: number;
  now?: () => number;
}

/** The two MobX signals a live order event bumps (see IncomingOrderStore). */
export interface OrdersLiveSignals {
  ordersRefreshEpoch: number;
  liveRevision: number;
}

export const ORDERS_FEED_DEBOUNCE_MS = 800;
export const ORDERS_FEED_MAX_WAIT_MS = 2500;
export const ORDERS_FEED_STALE_MS = 10_000;

/**
 * One shared copy of a list of orders, read by every screen that needs it.
 *
 * A live event (push, Hasura subscription, a row action) calls signal(); a burst
 * of them becomes one request after a short quiet period, and a request never
 * runs twice at once: events that land while one is in flight cost at most one
 * more run. Screens add themselves with retain() so nothing is fetched while
 * nobody reads the list, and ask for ensureFresh() on focus or app resume.
 */
export class OrdersFeed {
  orders: BusinessOrder[] = [];
  summary: OrdersSummary | null = null;
  loaded = false;
  /** True until the first load ends, and during a pull-to-refresh. */
  loading = false;
  error: string | null = null;

  private runtime = {
    retainers: 0,
    summaryRetainers: 0,
    inFlight: null as Promise<void> | null,
    dirty: false,
    manual: false,
    summaryStale: false,
    stale: false,
    timer: null as ReturnType<typeof setTimeout> | null,
    firstSignalAt: null as number | null,
    lastFetchedAt: 0,
    requests: 0,
  };
  private readonly deps: Required<
    Pick<OrdersFeedDeps, 'debounceMs' | 'maxWaitMs' | 'staleMs' | 'now'>
  > &
    OrdersFeedDeps;

  constructor(deps: OrdersFeedDeps) {
    this.deps = {
      debounceMs: ORDERS_FEED_DEBOUNCE_MS,
      maxWaitMs: ORDERS_FEED_MAX_WAIT_MS,
      staleMs: ORDERS_FEED_STALE_MS,
      now: () => Date.now(),
      ...deps,
    };
    makeAutoObservable(
      this,
      { orders: observable.ref, summary: observable.ref, runtime: false, deps: false } as never,
      { autoBind: true }
    );
  }

  /** Requests started so far (orders list calls); handy in tests and logs. */
  get requestCount(): number {
    return this.runtime.requests;
  }

  /** Reacts to live order events. Returns the disposer. */
  attach(signals: OrdersLiveSignals): () => void {
    const a = reaction(
      () => signals.ordersRefreshEpoch,
      () => this.signal()
    );
    const b = reaction(
      () => signals.liveRevision,
      () => this.signal()
    );
    return () => {
      a();
      b();
    };
  }

  /** A screen reads this feed. Release it when the screen goes away or loses focus. */
  retain(options: { summary?: boolean } = {}): () => void {
    this.runtime.retainers += 1;
    if (options.summary) this.runtime.summaryRetainers += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.runtime.retainers -= 1;
      if (options.summary) this.runtime.summaryRetainers -= 1;
      if (this.runtime.retainers <= 0) this.clearTimer();
    };
  }

  /** A live event happened. Coalesced; ignored (but remembered) while nobody reads the feed. */
  signal(): void {
    const r = this.runtime;
    if (r.retainers <= 0) {
      r.stale = true;
      return;
    }
    if (r.summaryRetainers <= 0) r.summaryStale = true;
    const now = this.deps.now();
    if (r.firstSignalAt == null) r.firstSignalAt = now;
    const waited = now - r.firstSignalAt;
    const delay = Math.max(0, Math.min(this.deps.debounceMs, this.deps.maxWaitMs - waited));
    if (r.timer) clearTimeout(r.timer);
    r.timer = setTimeout(() => {
      r.timer = null;
      r.firstSignalAt = null;
      void this.fetchNow(false);
    }, delay);
  }

  /** Focus or app resume: fetch only when nothing is loaded yet or the data is old. */
  ensureFresh(): Promise<void> {
    const r = this.runtime;
    const wantsSummary = this.wantsSummary;
    if (r.inFlight) {
      // The run in flight already covers "fresh"; only a summary asked for
      // after it started needs another look when it ends.
      return wantsSummary && this.summary == null
        ? r.inFlight.then(() => (this.summary == null ? this.ensureFresh() : undefined))
        : r.inFlight;
    }
    const old = this.deps.now() - r.lastFetchedAt > this.deps.staleMs;
    if (
      !this.loaded ||
      r.stale ||
      old ||
      (wantsSummary && (this.summary == null || r.summaryStale))
    ) {
      return this.fetchNow(false);
    }
    return r.inFlight ?? Promise.resolve();
  }

  /** Pull-to-refresh: fetch now (skipping the quiet period), never twice at once. */
  refresh(): Promise<void> {
    return this.fetchNow(true);
  }

  reset(): void {
    this.clearTimer();
    this.orders = [];
    this.summary = null;
    this.loaded = false;
    this.loading = false;
    this.error = null;
    this.runtime.lastFetchedAt = 0;
    this.runtime.stale = false;
    this.runtime.summaryStale = false;
  }

  private get wantsSummary(): boolean {
    return this.runtime.summaryRetainers > 0 && !!this.deps.fetchSummary;
  }

  private clearTimer(): void {
    const r = this.runtime;
    if (r.timer) clearTimeout(r.timer);
    r.timer = null;
    r.firstSignalAt = null;
  }

  private fetchNow(manual: boolean): Promise<void> {
    const r = this.runtime;
    this.clearTimer();
    if (manual) r.manual = true;
    if (r.inFlight) {
      // One more run after the current one picks up whatever changed meanwhile.
      r.dirty = true;
      return r.inFlight;
    }
    const run = async () => {
      do {
        r.dirty = false;
        await this.fetchOnce();
      } while (r.dirty && r.retainers > 0);
    };
    r.inFlight = run().finally(() => {
      r.inFlight = null;
    });
    return r.inFlight;
  }

  private async fetchOnce(): Promise<void> {
    const r = this.runtime;
    const showSpinner = !this.loaded || r.manual;
    const withSummary = this.wantsSummary;
    runInAction(() => {
      if (showSpinner) this.loading = true;
      if (!this.loaded) this.error = null;
    });
    r.requests += 1;
    const [ordersResult, summaryResult] = await Promise.allSettled([
      this.deps.fetchOrders(),
      withSummary ? this.deps.fetchSummary!() : Promise.resolve(null),
    ]);
    runInAction(() => {
      r.manual = false;
      r.lastFetchedAt = this.deps.now();
      if (ordersResult.status === 'fulfilled') {
        this.orders = ordersResult.value;
        this.loaded = true;
        this.error = null;
        r.stale = false;
      } else if (!this.loaded) {
        this.error =
          ordersResult.reason instanceof Error
            ? ordersResult.reason.message
            : 'Failed to load orders';
        this.orders = [];
      }
      // A failed refresh keeps the last good list instead of blanking the screen.
      if (summaryResult.status === 'fulfilled' && summaryResult.value) {
        this.summary = summaryResult.value;
        r.summaryStale = false;
      }
      this.loading = false;
    });
  }
}
