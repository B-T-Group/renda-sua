import { ReelMediaQueueService } from './reel-media-queue.service';

describe('ReelMediaQueueService', () => {
  const config = {
    get: jest.fn((key: string) => {
      if (key === 'aws') return { region: 'ca-central-1' };
      if (key === 'reels') {
        return {
          bucketName: 'rendasua-reels-dev',
          mediaQueueUrl: 'https://sqs.ca-central-1.amazonaws.com/123/reels.fifo',
        };
      }
      return undefined;
    }),
  };
  const muxApi = {
    isConfigured: jest.fn(),
    createAssetFromUrl: jest.fn(),
  };
  const aws = {
    generatePresignedDownloadUrl: jest.fn(),
  };
  const hasura = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const muxCleanup = {
    enqueue: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('ingests via Mux with presigned S3 URL when Mux is configured and cleans up superseded asset', async () => {
    muxApi.isConfigured.mockReturnValue(true);
    hasura.executeQuery.mockResolvedValueOnce({
      reels_by_pk: { mux_asset_id: 'old-asset-1' },
    });
    aws.generatePresignedDownloadUrl.mockResolvedValueOnce({
      url: 'https://s3.signed/source.mp4',
      expiresAt: new Date(),
    });
    muxApi.createAssetFromUrl.mockResolvedValueOnce({ id: 'new-asset-2' });
    hasura.executeMutation.mockResolvedValueOnce({});

    const service = new ReelMediaQueueService(
      config as never,
      muxApi as never,
      aws as never,
      hasura as never,
      muxCleanup as never
    );

    await service.enqueue('reel-1', 'source/b1/reel-1/video.mp4', 'merchant');

    expect(aws.generatePresignedDownloadUrl).toHaveBeenCalledWith({
      bucketName: 'rendasua-reels-dev',
      key: 'source/b1/reel-1/video.mp4',
      expiresIn: 3600,
    });
    expect(muxApi.createAssetFromUrl).toHaveBeenCalledWith({
      url: 'https://s3.signed/source.mp4',
      passthrough: { reelId: 'reel-1', stage: 'ingest' },
    });
    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('mux_asset_id:$assetId'),
      expect.objectContaining({ id: 'reel-1', assetId: 'new-asset-2' })
    );
    expect(muxCleanup.enqueue).toHaveBeenCalledWith(
      'old-asset-1',
      'asset_replaced',
      'reel-1'
    );
  });

  it('falls back to SQS when Mux is not configured', async () => {
    muxApi.isConfigured.mockReturnValue(false);
    const service = new ReelMediaQueueService(
      config as never,
      muxApi as never,
      aws as never,
      hasura as never,
      muxCleanup as never
    );
    const sendSpy = jest
      .spyOn((service as any).client, 'send')
      .mockResolvedValueOnce({});

    await service.enqueue('reel-1', 'source/b1/reel-1/video.mp4', 'ai');

    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(muxApi.createAssetFromUrl).not.toHaveBeenCalled();
  });
});
