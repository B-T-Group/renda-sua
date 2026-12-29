import { CatalogSyncService } from './catalog-sync.service';

const ok = (result: object) => ({ catalog_sync_tick: [{ result: { locked: false, queue: 0, ...result } }] });

describe('CatalogSyncService', () => {
  let executeMutation: jest.Mock;
  let svc: CatalogSyncService;
  beforeEach(() => {
    executeMutation = jest.fn();
    svc = new CatalogSyncService({ executeMutation } as any);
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

  it('does not overlap', async () => {
    executeMutation.mockResolvedValue(ok({}));
    await Promise.all([svc.tick(), svc.tick()]);
    expect(executeMutation).toHaveBeenCalledTimes(1);
  });
});
