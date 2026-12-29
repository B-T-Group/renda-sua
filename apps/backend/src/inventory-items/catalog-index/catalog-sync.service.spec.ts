import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { HASURA_UNAVAILABLE_MESSAGE } from '../../hasura/hasura-request.util';
import { resetCatalogAlerts } from './catalog-index.metrics';
import { CatalogSyncService } from './catalog-sync.service';

const ok = (result: object) => ({ catalog_sync_tick: [{ result: { locked: false, queue: 0, ...result } }] });

describe('CatalogSyncService', () => {
  let executeMutation: jest.Mock;
  let svc: CatalogSyncService;
  beforeEach(() => {
    executeMutation = jest.fn();
    svc = new CatalogSyncService({ executeMutation } as any);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('makes one call when idle', async () => {
    executeMutation.mockResolvedValue(ok({}));
    await svc.tick();
    expect(executeMutation).toHaveBeenCalledTimes(1);
  });

  it('keeps draining a sweep or backlog until done', async () => {
    executeMutation
      .mockResolvedValueOnce(ok({ sweeping: true }))
      .mockResolvedValueOnce(ok({ queue: 900 }))
      .mockResolvedValueOnce(ok({ drift: 0 }));
    await svc.tick();
    expect(executeMutation).toHaveBeenCalledTimes(3);
  });

  it('stops when another instance holds the lock', async () => {
    executeMutation.mockResolvedValue(ok({ locked: true, sweeping: true }));
    await svc.tick();
    expect(executeMutation).toHaveBeenCalledTimes(1);
  });

  it('swallows errors and backs off', async () => {
    executeMutation.mockRejectedValueOnce(new Error('missing function')).mockResolvedValue(ok({}));
    await expect(svc.tick(() => 100_000)).resolves.toBeUndefined();
    await svc.tick(() => 105_000);
    expect(executeMutation).toHaveBeenCalledTimes(1);
    await svc.tick(() => 200_000);
    expect(executeMutation).toHaveBeenCalledTimes(2);
  });

  it('does not Sentry-alert remapped Hasura unavailability', async () => {
    resetCatalogAlerts();
    const capture = jest.spyOn(Sentry, 'captureMessage').mockReturnValue('id');
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    executeMutation.mockRejectedValue(
      new HttpException(HASURA_UNAVAILABLE_MESSAGE, HttpStatus.SERVICE_UNAVAILABLE)
    );
    await svc.tick();
    expect(capture).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('event=sync_unavailable')
    );
    capture.mockRestore();
    warn.mockRestore();
  });

  it('Sentry-alerts real catalog sync failures', async () => {
    resetCatalogAlerts();
    const capture = jest.spyOn(Sentry, 'captureMessage').mockReturnValue('id');
    jest.spyOn(Sentry, 'withScope').mockImplementation(((cb: (s: unknown) => void) =>
      cb({
        setTag: jest.fn(),
        setLevel: jest.fn(),
        setExtras: jest.fn(),
        setFingerprint: jest.fn(),
      })) as never);
    executeMutation.mockRejectedValue(new Error('missing function'));
    await svc.tick();
    expect(capture).toHaveBeenCalledWith('catalog_index.sync_failed', 'warning');
    capture.mockRestore();
  });

  it('does not overlap', async () => {
    executeMutation.mockResolvedValue(ok({}));
    await Promise.all([svc.tick(), svc.tick()]);
    expect(executeMutation).toHaveBeenCalledTimes(1);
  });
});
