import { ReelMuxCleanupService } from './reel-mux-cleanup.service';

describe('ReelMuxCleanupService', () => {
  const hasura = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const muxApi = {
    isConfigured: jest.fn(() => true),
    deleteAsset: jest.fn(),
  };

  let service: ReelMuxCleanupService;

  beforeEach(() => {
    jest.clearAllMocks();
    muxApi.isConfigured.mockReturnValue(true);
    service = new ReelMuxCleanupService(hasura as never, muxApi as never);
  });

  it('enqueues and immediately deletes a Mux asset on success', async () => {
    const row = {
      id: 'cleanup-1',
      reel_id: 'reel-1',
      mux_asset_id: 'asset-1',
      reason: 'source_clip_replaced',
      status: 'pending',
      attempts: 0,
      max_attempts: 8,
      next_retry_at: new Date().toISOString(),
    };
    hasura.executeQuery.mockResolvedValueOnce({ reel_mux_cleanup: [] });
    hasura.executeMutation
      .mockResolvedValueOnce({ insert_reel_mux_cleanup_one: row })
      .mockResolvedValueOnce({ update_reel_mux_cleanup_by_pk: { id: row.id } });
    muxApi.deleteAsset.mockResolvedValueOnce('deleted');

    await service.enqueue('asset-1', 'source_clip_replaced', 'reel-1');

    expect(muxApi.deleteAsset).toHaveBeenCalledWith('asset-1');
    expect(hasura.executeMutation).toHaveBeenLastCalledWith(
      expect.stringContaining('status:"completed"'),
      expect.objectContaining({ id: 'cleanup-1', attempts: 1 })
    );
  });

  it('reuses existing pending row for idempotent duplicate enqueues', async () => {
    const existing = {
      id: 'cleanup-existing',
      reel_id: 'reel-1',
      mux_asset_id: 'asset-1',
      reason: 'reel_deleted',
      status: 'pending',
      attempts: 1,
      max_attempts: 8,
      next_retry_at: new Date().toISOString(),
    };
    hasura.executeQuery.mockResolvedValueOnce({
      reel_mux_cleanup: [existing],
    });
    hasura.executeMutation.mockResolvedValueOnce({
      update_reel_mux_cleanup_by_pk: { id: existing.id },
    });
    muxApi.deleteAsset.mockResolvedValueOnce('not_found');

    await service.enqueue('asset-1', 'reel_deleted', 'reel-1');

    expect(hasura.executeMutation).toHaveBeenCalledTimes(1);
    expect(muxApi.deleteAsset).toHaveBeenCalledWith('asset-1');
  });

  it('schedules retry with backoff on delete failure and marks failed at max_attempts', async () => {
    const rows = [
      {
        id: 'c-retry',
        reel_id: 'reel-1',
        mux_asset_id: 'asset-retry',
        reason: 'reel_deleted',
        status: 'pending',
        attempts: 1,
        max_attempts: 8,
        next_retry_at: new Date().toISOString(),
      },
      {
        id: 'c-exhaust',
        reel_id: 'reel-2',
        mux_asset_id: 'asset-exhaust',
        reason: 'reel_deleted',
        status: 'pending',
        attempts: 7,
        max_attempts: 8,
        next_retry_at: new Date().toISOString(),
      },
    ];
    hasura.executeQuery.mockResolvedValueOnce({ reel_mux_cleanup: rows });
    muxApi.deleteAsset
      .mockRejectedValueOnce(new Error('HTTP 503'))
      .mockRejectedValueOnce(new Error('HTTP 500'));
    hasura.executeMutation.mockResolvedValue({});

    const summary = await service.processPending();

    expect(summary).toEqual({ processed: 2, deleted: 0, failed: 2 });
    expect(hasura.executeMutation).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.objectContaining({
        id: 'c-retry',
        status: 'pending',
        attempts: 2,
      })
    );
    expect(hasura.executeMutation).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.objectContaining({
        id: 'c-exhaust',
        status: 'failed',
        attempts: 8,
      })
    );
  });
});
