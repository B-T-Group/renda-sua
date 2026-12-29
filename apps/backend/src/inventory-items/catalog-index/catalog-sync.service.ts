import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { HasuraSystemService } from '../../hasura/hasura-system.service';
import { isExpectedUnavailable } from '../../instrument';
import { catalogAlert, catalogMetric } from './catalog-index.metrics';
import { CATALOG_SYNC_TICK } from './catalog-index.queries';

export interface CatalogSyncResult {
  locked: boolean;
  items?: number;
  changed?: number;
  queue?: number;
  queue_age_s?: number;
  sweeping?: boolean;
  drift?: number | null;
}

const BATCH = 300;
const TICK_BUDGET_MS = 3_500;
const MAX_CALLS_PER_TICK = 20;
const SUMMARY_EVERY_MS = 5 * 60 * 1000;
const LAG_ALERT_S = 60;
const DRIFT_ALERT_ROWS = 20;

/**
 * Keeps catalog_listings in sync. All work happens inside catalog_sync_tick, which holds
 * an advisory lock, so running this on several instances is safe.
 * Must stay a singleton (no request-scoped dependencies) for @Cron to fire.
 */
@Injectable()
export class CatalogSyncService {
  private readonly logger = new Logger(CatalogSyncService.name);
  private running = false;
  private failures = 0;
  private retryAt = 0;
  private changed = 0;
  private summaryAt = 0;

  constructor(private readonly hasura: HasuraSystemService) {}

  @Cron('*/5 * * * * *', { disabled: process.env.NODE_ENV === 'test' })
  async scheduled(): Promise<void> {
    await this.tick();
  }

  async tick(clock: () => number = Date.now): Promise<void> {
    const start = clock();
    if (this.running || start < this.retryAt) return;
    this.running = true;
    try {
      await this.runTick(clock, start);
    } catch (error: any) {
      this.scheduleRetry(start);
      this.reportSyncFailure(error);
    } finally {
      this.running = false;
    }
  }

  private async runTick(clock: () => number, start: number): Promise<void> {
    let res: CatalogSyncResult | undefined;
    for (let call = 0; call < MAX_CALLS_PER_TICK; call++) {
      res = await this.oneCall();
      if (res.locked) return;
      this.changed += res.changed ?? 0;
      if (res.drift != null) this.reportDrift(res.drift);
      const more = res.sweeping || (res.queue ?? 0) >= BATCH;
      if (!more || clock() - start > TICK_BUDGET_MS) break;
    }
    this.failures = 0;
    this.report(res, clock());
  }

  private async oneCall(): Promise<CatalogSyncResult> {
    const out = await this.hasura.executeMutation<{
      catalog_sync_tick: Array<{ result: CatalogSyncResult }>;
    }>(CATALOG_SYNC_TICK, { batch: BATCH });
    const res = out?.catalog_sync_tick?.[0]?.result;
    if (!res) throw new Error('catalog_sync_tick returned nothing');
    return res;
  }

  private scheduleRetry(start: number): void {
    this.failures += 1;
    this.retryAt = start + Math.min(60_000, 5_000 * 2 ** Math.min(this.failures, 4));
  }

  private reportSyncFailure(error: unknown): void {
    const fields = {
      failures: this.failures,
      error: error instanceof Error ? error.message : String(error),
    };
    if (isExpectedUnavailable(error) || isExpectedUnavailable(fields.error)) {
      this.logger.warn(catalogMetric('sync_unavailable', fields));
      return;
    }
    // Also covers the window where the backend is deployed before the migration.
    catalogAlert(this.logger, 'sync_failed', fields);
  }

  private reportDrift(rows: number): void {
    this.logger.log(catalogMetric('reconcile_done', { drift: rows }));
    if (rows > DRIFT_ALERT_ROWS) catalogAlert(this.logger, 'reconcile_drift', { drift: rows });
  }

  private report(res: CatalogSyncResult | undefined, now: number): void {
    if (!res) return;
    const lag = Number(res.queue_age_s ?? 0);
    if (lag > LAG_ALERT_S) {
      catalogAlert(this.logger, 'queue_lag', { queue: res.queue, lag_s: lag });
    }
    if (now - this.summaryAt < SUMMARY_EVERY_MS) return;
    this.summaryAt = now;
    this.logger.log(
      catalogMetric('sync', { changed: this.changed, queue: res.queue, lag_s: lag, sweeping: res.sweeping })
    );
    this.changed = 0;
  }
}
