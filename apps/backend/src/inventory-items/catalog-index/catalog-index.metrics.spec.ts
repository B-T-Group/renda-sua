import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { HASURA_UNAVAILABLE_MESSAGE } from '../../hasura/hasura-request.util';
import { catalogAlert, resetCatalogAlerts } from './catalog-index.metrics';

describe('catalogAlert', () => {
  let logger: Logger;
  let capture: jest.SpyInstance;

  beforeEach(() => {
    resetCatalogAlerts();
    logger = { error: jest.fn() } as unknown as Logger;
    jest.spyOn(Sentry, 'withScope').mockImplementation(((cb: (s: unknown) => void) =>
      cb({
        setTag: jest.fn(),
        setLevel: jest.fn(),
        setExtras: jest.fn(),
        setFingerprint: jest.fn(),
      })) as never);
    capture = jest.spyOn(Sentry, 'captureMessage').mockReturnValue('id');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not Sentry remapped Hasura unavailability', () => {
    catalogAlert(logger, 'sync_failed', {
      failures: 1,
      error: HASURA_UNAVAILABLE_MESSAGE,
    });
    expect(logger.error).toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });

  it('Sentry-alerts application sync failures', () => {
    catalogAlert(logger, 'sync_failed', {
      failures: 1,
      error: 'missing function',
    });
    expect(capture).toHaveBeenCalledWith('catalog_index.sync_failed', 'warning');
  });
});
