import { MuxWebhookService, type MuxWebhookEvent } from './mux-webhook.service';

describe('MuxWebhookService', () => {
  const hasura = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const muxApi = {
    createClippedAsset: jest.fn(),
  };
  const cleanup = {
    enqueue: jest.fn(),
  };
  const aiReview = {
    requestReview: jest.fn(),
  };
  const merchantNotify = {
    notifyLive: jest.fn(),
    notifyAutoSponsoredLive: jest.fn(),
    notifyPendingReview: jest.fn(),
    notifyFailed: jest.fn(),
  };

  let service: MuxWebhookService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new MuxWebhookService(
      hasura as never,
      muxApi as never,
      cleanup as never,
      aiReview as never,
      merchantNotify as never
    );
  });

  const baseReel = {
    id: 'reel-1',
    generation_source: 'merchant',
    platform_sponsored: false,
    processing_status: 'processing',
    moderation_status: 'pending',
    mux_asset_id: 'asset-1',
    mux_playback_id: null,
    mux_source_asset_id: null,
    video_provider: 'cloudfront',
    deleted_at: null,
  };

  function readyEvent(overrides: {
    assetId?: string;
    playbackId?: string;
    duration?: number;
    passthrough: Record<string, unknown>;
  }): MuxWebhookEvent {
    return {
      type: 'video.asset.ready',
      data: {
        id: overrides.assetId ?? 'asset-1',
        duration: overrides.duration ?? 18.4,
        passthrough: JSON.stringify(overrides.passthrough),
        playback_ids: [{ id: overrides.playbackId ?? 'play-1', policy: 'public' }],
        tracks: [{ type: 'video', max_width: 720, max_height: 1280 }],
      },
    };
  }

  it('finalizes merchant reel <= 30.5s directly and triggers AI review', async () => {
    hasura.executeQuery.mockResolvedValueOnce({ reels_by_pk: baseReel });
    hasura.executeMutation.mockResolvedValueOnce({});

    const res = await service.handleEvent(
      readyEvent({
        duration: 24.5,
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    );

    expect(res).toEqual(
      expect.objectContaining({ handled: true, action: 'merchant_reel_finalized' })
    );
    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        id: 'reel-1',
        changes: expect.objectContaining({
          processing_status: 'ready',
          mux_asset_id: 'asset-1',
          mux_playback_id: 'play-1',
          video_provider: 'mux',
          video_url: 'https://stream.mux.com/play-1.m3u8?max_resolution=720p',
          thumbnail_url:
            'https://image.mux.com/play-1/thumbnail.jpg?width=640&fit_mode=smartcrop',
          duration_ms: 24500,
          width: 720,
          height: 1280,
        }),
      })
    );
    expect(aiReview.requestReview).toHaveBeenCalledWith('reel-1');
    expect(merchantNotify.notifyPendingReview).toHaveBeenCalledWith('reel-1');
  });

  it('auto-approves AI-generated reel <= 30.5s without calling AI review', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: { ...baseReel, generation_source: 'ai', platform_sponsored: true },
    });
    hasura.executeMutation.mockResolvedValue({});

    const res = await service.handleEvent(
      readyEvent({
        duration: 8,
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    );

    expect(res.action).toBe('ai_reel_finalized');
    expect(aiReview.requestReview).not.toHaveBeenCalled();
    expect(merchantNotify.notifyAutoSponsoredLive).toHaveBeenCalledWith('reel-1');
  });

  it('triggers 2-step 30s clip when ingest duration is > 30.5s and <= 120.5s', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: { ...baseReel, mux_asset_id: 'asset-source-1' },
    });
    muxApi.createClippedAsset.mockResolvedValueOnce({ id: 'asset-clipped-1' });
    hasura.executeMutation.mockResolvedValueOnce({});

    const res = await service.handleEvent(
      readyEvent({
        assetId: 'asset-source-1',
        duration: 65,
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    );

    expect(res).toEqual(
      expect.objectContaining({
        handled: true,
        action: 'clip_triggered',
        assetId: 'asset-clipped-1',
      })
    );
    expect(muxApi.createClippedAsset).toHaveBeenCalledWith({
      sourceAssetId: 'asset-source-1',
      endTimeSeconds: 30,
      passthrough: {
        reelId: 'reel-1',
        stage: 'clip',
        sourceAssetId: 'asset-source-1',
      },
    });
    expect(aiReview.requestReview).not.toHaveBeenCalled();
  });

  it('is idempotent if video.asset.ready is redelivered for a source asset already clipped', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: {
        ...baseReel,
        mux_source_asset_id: 'asset-source-1',
        mux_asset_id: 'asset-clipped-1',
      },
    });

    const res = await service.handleEvent(
      readyEvent({
        assetId: 'asset-source-1',
        duration: 65,
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    );

    expect(res).toEqual(
      expect.objectContaining({
        handled: true,
        action: 'clip_already_triggered',
        assetId: 'asset-clipped-1',
      })
    );
    expect(muxApi.createClippedAsset).not.toHaveBeenCalled();
  });

  it('finalizes clipped asset and enqueues source asset for cleanup', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: {
        ...baseReel,
        mux_asset_id: 'asset-clipped-1',
        mux_source_asset_id: 'asset-source-1',
      },
    });
    hasura.executeMutation.mockResolvedValueOnce({});

    const res = await service.handleEvent(
      readyEvent({
        assetId: 'asset-clipped-1',
        playbackId: 'play-clip-1',
        duration: 30,
        passthrough: {
          reelId: 'reel-1',
          stage: 'clip',
          sourceAssetId: 'asset-source-1',
        },
      })
    );

    expect(res.action).toBe('clip_finalized');
    expect(cleanup.enqueue).toHaveBeenCalledWith(
      'asset-source-1',
      'source_clip_replaced',
      'reel-1'
    );
    expect(aiReview.requestReview).toHaveBeenCalledWith('reel-1');
  });

  it('rejects uploads > 120.5s and enqueues source asset for cleanup', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: { ...baseReel, mux_asset_id: 'asset-long-1' },
    });
    hasura.executeMutation.mockResolvedValueOnce({});

    const res = await service.handleEvent(
      readyEvent({
        assetId: 'asset-long-1',
        duration: 145,
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    );

    expect(res.action).toBe('rejected_duration_exceeded');
    expect(cleanup.enqueue).toHaveBeenCalledWith(
      'asset-long-1',
      'duration_exceeded',
      'reel-1'
    );
    expect(merchantNotify.notifyFailed).toHaveBeenCalledWith('reel-1');
    expect(aiReview.requestReview).not.toHaveBeenCalled();
  });

  it('swaps backfill reels atomically without re-moderation or notifications', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: {
        ...baseReel,
        processing_status: 'ready',
        moderation_status: 'approved',
        mux_asset_id: null,
        video_provider: 'cloudfront',
      },
    });
    hasura.executeMutation.mockResolvedValueOnce({});

    const res = await service.handleEvent(
      readyEvent({
        assetId: 'asset-bf-1',
        playbackId: 'play-bf-1',
        duration: 12,
        passthrough: { reelId: 'reel-1', stage: 'backfill' },
      })
    );

    expect(res.action).toBe('backfill_swapped');
    const changes = hasura.executeMutation.mock.calls[0][1].changes;
    expect(changes).toMatchObject({
      mux_asset_id: 'asset-bf-1',
      mux_playback_id: 'play-bf-1',
      video_provider: 'mux',
      video_url: 'https://stream.mux.com/play-bf-1.m3u8?max_resolution=720p',
    });
    expect(changes).not.toHaveProperty('moderation_status');
    expect(aiReview.requestReview).not.toHaveBeenCalled();
    expect(merchantNotify.notifyPendingReview).not.toHaveBeenCalled();
    expect(merchantNotify.notifyLive).not.toHaveBeenCalled();
  });

  it('is an idempotent no-op on webhook redelivery for already-finalized reel', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: {
        ...baseReel,
        processing_status: 'ready',
        video_provider: 'mux',
        mux_asset_id: 'asset-1',
        mux_playback_id: 'play-1',
      },
    });

    const res = await service.handleEvent(
      readyEvent({
        assetId: 'asset-1',
        playbackId: 'play-1',
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    );

    expect(res.action).toBe('idempotent_noop');
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(aiReview.requestReview).not.toHaveBeenCalled();
  });

  it('marks ingest reel failed on video.asset.errored and cleans up asset', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: { ...baseReel, mux_asset_id: 'asset-bad' },
    });
    hasura.executeMutation.mockResolvedValueOnce({});

    const res = await service.handleEvent({
      type: 'video.asset.errored',
      data: {
        id: 'asset-bad',
        passthrough: JSON.stringify({ reelId: 'reel-1', stage: 'ingest' }),
        errors: { messages: ['Corrupt video stream'] },
      },
    });

    expect(res.action).toBe('marked_failed');
    expect(cleanup.enqueue).toHaveBeenCalledWith(
      'asset-bad',
      'asset_errored',
      'reel-1'
    );
    expect(merchantNotify.notifyFailed).toHaveBeenCalledWith('reel-1');
  });

  it('preserves live CloudFront reel if backfill asset errors', async () => {
    const res = await service.handleEvent({
      type: 'video.asset.errored',
      data: {
        id: 'asset-bf-bad',
        passthrough: JSON.stringify({ reelId: 'reel-1', stage: 'backfill' }),
        errors: { messages: ['Input unreachable'] },
      },
    });

    expect(res.action).toBe('backfill_errored_preserved_cloudfront');
    expect(cleanup.enqueue).toHaveBeenCalledWith(
      'asset-bf-bad',
      'asset_errored',
      'reel-1'
    );
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(merchantNotify.notifyFailed).not.toHaveBeenCalled();
  });

  it('ignores a late ready webhook from a replaced Mux asset', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: {
        ...baseReel,
        processing_status: 'ready',
        video_provider: 'mux',
        mux_asset_id: 'asset-new',
        mux_playback_id: 'play-new',
      },
    });

    const res = await service.handleEvent(
      readyEvent({
        assetId: 'asset-old',
        playbackId: 'play-old',
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    );

    expect(res.action).toBe('ignored_stale_asset');
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(cleanup.enqueue).toHaveBeenCalledWith(
      'asset-old',
      'stale_webhook_asset',
      'reel-1'
    );
    expect(aiReview.requestReview).not.toHaveBeenCalled();
  });

  it('retries a ready webhook that arrives before the new asset id is saved', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: { ...baseReel, mux_asset_id: 'asset-old' },
    });

    await expect(
      service.handleEvent(
        readyEvent({
          assetId: 'asset-new',
          passthrough: { reelId: 'reel-1', stage: 'ingest' },
        })
      )
    ).rejects.toThrow('is not current');
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('does not fail a ready reel when a replaced asset later errors', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: {
        ...baseReel,
        processing_status: 'ready',
        video_provider: 'mux',
        mux_asset_id: 'asset-new',
        mux_playback_id: 'play-new',
      },
    });

    const res = await service.handleEvent({
      type: 'video.asset.errored',
      data: {
        id: 'asset-old',
        passthrough: JSON.stringify({ reelId: 'reel-1', stage: 'ingest' }),
        errors: { messages: ['superseded'] },
      },
    });

    expect(res.action).toBe('ignored_stale_asset');
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(merchantNotify.notifyFailed).not.toHaveBeenCalled();
  });

  it('finalizes a clip whose ready webhook arrives before mux_asset_id is swapped', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: {
        ...baseReel,
        mux_asset_id: 'asset-source-1',
        mux_source_asset_id: null,
      },
    });
    hasura.executeMutation.mockResolvedValueOnce({});

    const res = await service.handleEvent(
      readyEvent({
        assetId: 'asset-clipped-1',
        playbackId: 'play-clip-1',
        duration: 30,
        passthrough: {
          reelId: 'reel-1',
          stage: 'clip',
          sourceAssetId: 'asset-source-1',
        },
      })
    );

    expect(res.action).toBe('clip_finalized');
    expect(aiReview.requestReview).toHaveBeenCalledWith('reel-1');
  });

  it.each([
    [30.5, 'merchant_reel_finalized'],
    [30.51, 'clip_triggered'],
    [120.5, 'clip_triggered'],
    [120.51, 'rejected_duration_exceeded'],
  ] as const)(
    'applies duration boundary %s as %s',
    async (duration, action) => {
      hasura.executeQuery.mockResolvedValueOnce({ reels_by_pk: baseReel });
      hasura.executeMutation.mockResolvedValue({});
      muxApi.createClippedAsset.mockResolvedValueOnce({ id: 'asset-clipped-1' });

      const res = await service.handleEvent(
        readyEvent({
          duration,
          passthrough: { reelId: 'reel-1', stage: 'ingest' },
        })
      );

      expect(res.action).toBe(action);
    }
  );

  it('finalizes ingest when Mux omits duration instead of clipping', async () => {
    hasura.executeQuery.mockResolvedValueOnce({ reels_by_pk: baseReel });
    hasura.executeMutation.mockResolvedValueOnce({});

    const event = readyEvent({
      duration: 24.5,
      passthrough: { reelId: 'reel-1', stage: 'ingest' },
    });
    delete event.data?.duration;

    const res = await service.handleEvent(event);
    expect(res.action).toBe('merchant_reel_finalized');
    expect(muxApi.createClippedAsset).not.toHaveBeenCalled();
  });

  it('does not finalize when the ready asset has no playback id', async () => {
    hasura.executeQuery.mockResolvedValueOnce({ reels_by_pk: baseReel });

    const res = await service.handleEvent({
      type: 'video.asset.ready',
      data: {
        id: 'asset-1',
        duration: 18,
        passthrough: JSON.stringify({ reelId: 'reel-1', stage: 'ingest' }),
        playback_ids: [],
      },
    });

    expect(res).toEqual(
      expect.objectContaining({
        handled: false,
        action: 'missing_playback_id',
        reelId: 'reel-1',
      })
    );
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(aiReview.requestReview).not.toHaveBeenCalled();
  });

  it('cleans up a ready asset when the reel was already deleted', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: { ...baseReel, deleted_at: '2026-12-26T00:00:00.000Z' },
    });

    const res = await service.handleEvent(
      readyEvent({
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    );

    expect(res.action).toBe('cleaned_up_deleted_reel');
    expect(cleanup.enqueue).toHaveBeenCalledWith(
      'asset-1',
      'reel_deleted',
      'reel-1'
    );
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });
});
