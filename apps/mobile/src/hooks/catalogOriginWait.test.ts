import { describe, expect, it } from 'vitest';
import {
  CATALOG_ORIGIN_WAIT_TIMEOUT_MS,
  isCatalogOriginWaitOver,
} from './catalogOriginWait';

describe('isCatalogOriginWaitOver', () => {
  it('holds the first Shop list request while the location check is pending', () => {
    expect(isCatalogOriginWaitOver({ originResolved: false, waitTimedOut: false })).toBe(false);
  });

  it('starts the list once the location check settles (fix, denied or error)', () => {
    expect(isCatalogOriginWaitOver({ originResolved: true, waitTimedOut: false })).toBe(true);
  });

  it('starts the list without an origin when the location check is slow', () => {
    expect(isCatalogOriginWaitOver({ originResolved: false, waitTimedOut: true })).toBe(true);
  });

  it('uses a short timeout', () => {
    expect(CATALOG_ORIGIN_WAIT_TIMEOUT_MS).toBeGreaterThan(0);
    expect(CATALOG_ORIGIN_WAIT_TIMEOUT_MS).toBeLessThanOrEqual(2000);
  });
});
