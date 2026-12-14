import { makeAutoObservable, observable, runInAction } from 'mobx';
import type { BusinessOrder } from '../types/business/orders';

export const ORDERS_SEARCH_DEBOUNCE_MS = 400;
export const ORDERS_SEARCH_MIN_CHARS = 3;

export interface OrdersServerSearchDeps {
  search: (term: string, signal: AbortSignal) => Promise<BusinessOrder[]>;
  debounceMs?: number;
  minChars?: number;
}

/**
 * Server search over all orders, including closed ones that are not loaded.
 * Loaded orders are filtered locally on every keystroke by the screen; this
 * only asks the server after a quiet 400 ms and at least 3 characters, and a
 * newer term cancels the request still in flight.
 */
export class OrdersServerSearch {
  results: BusinessOrder[] = [];
  searching = false;
  error: string | null = null;

  private runtime = {
    timer: null as ReturnType<typeof setTimeout> | null,
    controller: null as AbortController | null,
    term: '',
    requests: 0,
  };
  private readonly debounceMs: number;
  private readonly minChars: number;

  constructor(private readonly deps: OrdersServerSearchDeps) {
    this.debounceMs = deps.debounceMs ?? ORDERS_SEARCH_DEBOUNCE_MS;
    this.minChars = deps.minChars ?? ORDERS_SEARCH_MIN_CHARS;
    makeAutoObservable(
      this,
      { results: observable.ref, runtime: false, deps: false } as never,
      { autoBind: true }
    );
  }

  get requestCount(): number {
    return this.runtime.requests;
  }

  setTerm(raw: string): void {
    const term = raw.trim();
    const r = this.runtime;
    if (term === r.term) return;
    r.term = term;
    this.cancel();
    if (term.length < this.minChars) {
      this.results = [];
      this.searching = false;
      this.error = null;
      return;
    }
    this.searching = true;
    r.timer = setTimeout(() => {
      r.timer = null;
      void this.run(term);
    }, this.debounceMs);
  }

  dispose(): void {
    this.cancel();
  }

  private cancel(): void {
    const r = this.runtime;
    if (r.timer) clearTimeout(r.timer);
    r.timer = null;
    r.controller?.abort();
    r.controller = null;
  }

  private async run(term: string): Promise<void> {
    const r = this.runtime;
    const controller = new AbortController();
    r.controller = controller;
    r.requests += 1;
    try {
      const orders = await this.deps.search(term, controller.signal);
      if (controller.signal.aborted || r.term !== term) return;
      runInAction(() => {
        this.results = orders;
        this.error = null;
      });
    } catch (e) {
      if (controller.signal.aborted || r.term !== term) return;
      runInAction(() => {
        this.results = [];
        this.error = e instanceof Error ? e.message : 'Search failed';
      });
    } finally {
      if (r.controller === controller) {
        r.controller = null;
        runInAction(() => {
          this.searching = false;
        });
      }
    }
  }
}
