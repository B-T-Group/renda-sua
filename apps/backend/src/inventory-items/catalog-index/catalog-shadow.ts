import { Logger } from '@nestjs/common';
import type { PaginatedInventoryItems } from '../inventory-items.service';
import { comparePage, type CompareIndex, type CompareTarget } from './catalog-compare';
import { catalogAlert, catalogMetric } from './catalog-index.metrics';
import { parityFields } from './catalog-parity';
import type { ShadowConfig } from './catalog-index.rollout';

export const SHADOW_MAX_FAILURES = 3;
export const SHADOW_PAUSE_MS = 30 * 60_000;

/** Samples served requests and compares them with the index after the response has gone out. */
export class CatalogShadow {
  private readonly logger = new Logger('CatalogShadow');
  private busy = false;
  private failures = 0;
  private nextAt = 0;

  constructor(private readonly config: ShadowConfig, private readonly random = Math.random) {}

  /** True when this request should be compared. */
  wants(now = Date.now()): boolean {
    return this.config.rate > 0 && !this.busy && now >= this.nextAt && this.random() < this.config.rate;
  }

  /** Never throws and never delays the caller. The returned promise exists for tests. */
  run(resolve: () => Promise<CompareTarget | null>, index: CompareIndex, served: PaginatedInventoryItems, servedMs?: number): Promise<void> {
    this.busy = true;
    this.nextAt = Date.now() + this.config.minIntervalMs;
    return new Promise<void>((done) => setImmediate(done))
      .then(async () => {
        const target = await resolve();
        if (!target) return;
        const { result, indexMs } = await comparePage(target, index, served);
        this.failures = 0;
        const line = catalogMetric('shadow', { country: target.country, sort: target.sort, page: target.page, ...parityFields(result), index_ms: indexMs, served_ms: servedMs });
        if (result.verdict === 'mismatch') this.logger.warn(line);
        else this.logger.log(line);
      })
      .catch((error) => {
        // Data-layer errors can echo request arguments; log only short codes.
        const message = String(error?.message ?? '');
        const reason = /^[a-z_]{1,40}$/.test(message) ? message : String(error?.name ?? 'error').slice(0, 40);
        this.logger.warn(catalogMetric('shadow_error', { reason }));
        if (reason === 'pending' || ++this.failures < SHADOW_MAX_FAILURES) return;
        this.failures = 0;
        this.nextAt = Date.now() + SHADOW_PAUSE_MS;
        catalogAlert(this.logger, 'shadow_paused', { reason });
      })
      .finally(() => { this.busy = false; })
      .catch(() => undefined);
  }
}
