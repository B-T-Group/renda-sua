import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { isExpectedUnavailable } from '../../instrument';

type Fields = Record<string, string | number | boolean | null | undefined>;
const ALERT_EVERY_MS = 15 * 60 * 1000;
const lastAlert = new Map<string, number>();

/** Clears the 15-minute Sentry budget. Used by unit tests only. */
export function resetCatalogAlerts(): void {
  lastAlert.clear();
}

/** One structured line per event: `catalog_index event=... key=value`. */
export function catalogMetric(event: string, fields: Fields = {}): string {
  const parts = Object.entries(fields)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${typeof v === 'string' ? v.replace(/\s+/g, '_').slice(0, 200) : v}`);
  return ['catalog_index', `event=${event}`, ...parts].join(' ');
}

/** Logs every time and reports to Sentry at most once per 15 minutes per event. */
export function catalogAlert(logger: Logger, event: string, fields: Fields = {}): void {
  const line = catalogMetric(event, fields);
  logger.error(line);
  // Remapped Hasura/Redis blips already drop from HTTP 503; do not consume the alert budget.
  if (isExpectedUnavailable(fields.error)) return;
  const now = Date.now();
  if (now - (lastAlert.get(event) ?? 0) < ALERT_EVERY_MS) return;
  lastAlert.set(event, now);
  try {
    Sentry.withScope((scope) => {
      scope.setTag('catalog_index', event);
      scope.setLevel('warning');
      scope.setExtras({ ...fields });
      scope.setFingerprint(['catalog_index', event]);
      Sentry.captureMessage(`catalog_index.${event}`, 'warning');
    });
  } catch {
    // Alerting must never break catalog serving or sync.
  }
}
