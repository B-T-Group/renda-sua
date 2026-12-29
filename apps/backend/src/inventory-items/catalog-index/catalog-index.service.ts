import { createHash } from 'crypto';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { CatalogCacheService } from '../../catalog-cache/catalog-cache.service';
import { HasuraSystemService } from '../../hasura/hasura-system.service';
import { catalogAlert, catalogMetric } from './catalog-index.metrics';
import { CATALOG_PAGE, CATALOG_PARITY_INPUTS } from './catalog-index.queries';
import type { ParityInputs } from './catalog-parity';
import { ALL_MARKETS, CATALOG_INDEX_MARKETS, catalogIndexSort, catalogShadowConfig } from './catalog-index.rollout';
import { CatalogShadow } from './catalog-shadow';
import type { CompareTarget } from './catalog-compare';
import type { PaginatedInventoryItems } from '../inventory-items.service';

export interface CatalogPageArgs {
  country: string;
  lane: 'shop';
  sort: string;
  limit: number;
  offset: number;
  include_unavailable: boolean;
  state?: string;
  category?: string;
  subcategory?: string;
  location_name?: string;
  business_name?: string;
  brand?: string;
  min_price?: number;
  max_price?: number;
  currency?: string;
  location_id?: string;
  business_id?: string;
  collection?: string;
  origin?: { lat: number; lng: number; country: string; state: string; city: string };
  history?: { inv: string[]; item: string[]; brand: string[]; cat: number[] };
  total?: number;
  /** false turns the store diversity re-rank off, for measurement only. */
  diversify?: boolean;
}

export interface CatalogPage {
  total: number;
  rows: Array<[string, string]>;
}

export const CATALOG_PAGE_TIMEOUT_MS = 1500;
/** Whole attempt, hydration included. Past this the original path answers. */
export const CATALOG_INDEX_BUDGET_MS = 4000;
const BREAKER_FAILURES = 5;
const BREAKER_OPEN_MS = 30_000;
const COUNT_TTL_S = 60;
const FILTER_KEYS = ['state', 'category', 'subcategory', 'location_name', 'business_name', 'brand',
  'min_price', 'max_price', 'currency', 'location_id', 'business_id', 'collection'] as const;

function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what}_timeout`)), ms);
  });
  return Promise.race([work, expired]).finally(() => clearTimeout(timer));
}

/** Reads pages from catalog_listings and guards the path with timeouts and a circuit breaker. */
@Injectable()
export class CatalogIndexService {
  private readonly logger = new Logger(CatalogIndexService.name);
  private failures = 0;
  private openUntil = 0;
  protected markets: ReadonlySet<string> = CATALOG_INDEX_MARKETS;
  protected shadow = new CatalogShadow(catalogShadowConfig());

  constructor(
    private readonly hasura: HasuraSystemService,
    @Optional() private readonly cache?: CatalogCacheService
  ) {}

  sortFor(p: Parameters<typeof catalogIndexSort>[0]) {
    return this.markets.size ? catalogIndexSort(p, this.markets) : null;
  }

  /** Runs one attempt. Returns null when the caller must fall back to the original path. */
  async attempt<T>(ctx: { country: string; sort: string }, work: () => Promise<T>): Promise<T | null> {
    const start = Date.now();
    if (start < this.openUntil) return null;
    try {
      const out = await withTimeout(work(), CATALOG_INDEX_BUDGET_MS, 'index');
      this.failures = 0;
      this.logger.log(catalogMetric('served', { path: 'index', ...ctx, ms: Date.now() - start }));
      return out;
    } catch (error: any) {
      const reason = String(error?.message ?? error);
      if (reason !== 'pending') {
        this.failures += 1;
        if (this.failures >= BREAKER_FAILURES) {
          this.openUntil = Date.now() + BREAKER_OPEN_MS;
          this.failures = BREAKER_FAILURES - 1;
          catalogAlert(this.logger, 'breaker_open', { ...ctx, reason });
        }
        if (reason === 'stale') catalogAlert(this.logger, 'stale', ctx);
      }
      this.logger.warn(catalogMetric('fallback', { ...ctx, reason, ms: Date.now() - start }));
      return null;
    }
  }

  recordLegacy(ctx: { country: string; sort: string }, ms: number): void {
    this.logger.log(catalogMetric('served', { path: 'legacy', ...ctx, ms }));
  }

  /** The sort a comparison would use for any market. */
  comparableSort(p: Parameters<typeof catalogIndexSort>[0]) {
    return catalogIndexSort(p, ALL_MARKETS);
  }

  /** Whether to compare this served request in the background. */
  wantsShadow(p: Parameters<typeof catalogIndexSort>[0]): boolean {
    if (p.country && this.markets.has(p.country)) return false;
    return Boolean(this.comparableSort({ ...p, country: p.country || 'UNKNOWN' })) && this.shadow.wants();
  }

  runShadow(resolve: () => Promise<CompareTarget | null>, served: PaginatedInventoryItems, servedMs?: number) {
    return this.shadow.run(resolve, this, served, servedMs);
  }

  /** Uncached page read for comparisons, so cached totals are neither used nor written. */
  async comparePage(args: CatalogPageArgs): Promise<CatalogPage> {
    return this.fetchPage(args);
  }

  async parityInputs(args: { country?: string; location_id?: string; ids?: string[]; markets?: boolean; photo?: boolean }): Promise<ParityInputs> {
    const res = await withTimeout(
      this.hasura.executeQuery<{ catalog_parity_inputs: Array<{ result: ParityInputs }> }>(CATALOG_PARITY_INPUTS, { args }),
      CATALOG_INDEX_BUDGET_MS,
      'inputs'
    );
    const out = res?.catalog_parity_inputs?.[0]?.result;
    if (!out?.rows) throw new Error('bad_inputs');
    return out;
  }

  async page(args: CatalogPageArgs): Promise<CatalogPage> {
    const countKey = this.countKey(args);
    const cached = countKey ? await this.cache?.get(countKey) : null;
    const known = cached ? Number(cached) : undefined;
    const out = await this.fetchPage({ ...args, total: known });
    // Empty filtered results are not cached, so a newly stocked store shows up at once.
    if (countKey && known === undefined && out.total > 0) {
      void this.cache?.set(countKey, String(out.total), { ttlSeconds: COUNT_TTL_S }).catch(() => undefined);
    }
    return out;
  }

  private async fetchPage(args: CatalogPageArgs): Promise<CatalogPage> {
    const res = await withTimeout(
      this.hasura.executeQuery<{ catalog_page: Array<{ result: CatalogPage & { error?: string } }> }>(
        CATALOG_PAGE,
        { args }
      ),
      CATALOG_PAGE_TIMEOUT_MS,
      'page'
    );
    const out = res?.catalog_page?.[0]?.result;
    if (out?.error) throw new Error(out.error);
    if (!out || !Number.isInteger(out.total) || !Array.isArray(out.rows)) throw new Error('bad_page');
    return out;
  }

  private countKey(args: CatalogPageArgs): string | null {
    const filters = FILTER_KEYS.map((k) => args[k] ?? null);
    if (filters.every((v) => v === null)) return null;
    // deals and top_rated count a narrower set than the other sorts.
    const scope = args.sort === 'deals' ? ['deals'] : args.sort === 'top_rated' ? ['accepting'] : [];
    const raw = JSON.stringify([args.country, args.lane, args.include_unavailable, filters, ...scope]);
    return `index-count:${createHash('sha1').update(raw).digest('hex')}`;
  }
}
