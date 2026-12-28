import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MuxApiService } from './mux-api.service';

describe('MuxApiService', () => {
  const fetchMock = jest.fn();
  const originalFetch = global.fetch;

  function service(mux?: { tokenId?: string; tokenSecret?: string }) {
    const config = {
      get: jest.fn((key: string) => (key === 'mux' ? mux : undefined)),
    };
    return new MuxApiService(config as unknown as ConfigService);
  }

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('reports configured only when both Mux tokens are present', () => {
    expect(service({ tokenId: 'id', tokenSecret: 'secret' }).isConfigured()).toBe(true);
    expect(service({ tokenId: 'id' }).isConfigured()).toBe(false);
    expect(service(undefined).isConfigured()).toBe(false);
  });

  it('creates a public basic asset from a source URL with serialized passthrough', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ data: { id: 'asset-1', status: 'preparing' } }),
    });
    const mux = service({ tokenId: 'tok', tokenSecret: 'sec' });

    await expect(
      mux.createAssetFromUrl({
        url: 'https://cdn.example.com/reel.mp4',
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    ).resolves.toEqual({ id: 'asset-1', status: 'preparing' });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.mux.com/video/v1/assets',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: `Basic ${Buffer.from('tok:sec', 'utf8').toString('base64')}`,
          'Content-Type': 'application/json',
        }),
      })
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      input: [{ url: 'https://cdn.example.com/reel.mp4' }],
      playback_policy: ['public'],
      video_quality: 'basic',
      passthrough: JSON.stringify({ reelId: 'reel-1', stage: 'ingest' }),
    });
  });

  it('clips from mux://assets with the default 30s end time', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ data: { id: 'clip-1' } }),
    });
    await service({ tokenId: 'tok', tokenSecret: 'sec' }).createClippedAsset({
      sourceAssetId: 'asset-src',
      passthrough: { reelId: 'reel-1', stage: 'clip', sourceAssetId: 'asset-src' },
    });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).input).toEqual([
      { url: 'mux://assets/asset-src', start_time: 0, end_time: 30 },
    ]);
  });

  it('fails closed when Mux credentials are missing or the asset id is empty', async () => {
    await expect(
      service(undefined).createAssetFromUrl({
        url: 'https://cdn.example.com/reel.mp4',
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ data: {} }),
    });
    await expect(
      service({ tokenId: 'tok', tokenSecret: 'sec' }).createAssetFromUrl({
        url: 'https://cdn.example.com/reel.mp4',
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    ).rejects.toThrow('empty asset ID');
  });

  it('maps create HTTP failures to ServiceUnavailableException', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 502,
      text: async () => 'upstream',
    });
    await expect(
      service({ tokenId: 'tok', tokenSecret: 'sec' }).createAssetFromUrl({
        url: 'https://cdn.example.com/reel.mp4',
        passthrough: { reelId: 'reel-1', stage: 'ingest' },
      })
    ).rejects.toThrow('HTTP 502');
  });

  it('treats delete 204 and 404 as success and encodes the asset id', async () => {
    const mux = service({ tokenId: 'tok', tokenSecret: 'sec' });
    fetchMock.mockResolvedValueOnce({ status: 204 });
    await expect(mux.deleteAsset('asset/1')).resolves.toBe('deleted');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.mux.com/video/v1/assets/asset%2F1',
      expect.objectContaining({ method: 'DELETE' })
    );

    fetchMock.mockResolvedValueOnce({ status: 404 });
    await expect(mux.deleteAsset('gone')).resolves.toBe('not_found');

    fetchMock.mockResolvedValueOnce({
      status: 500,
      text: async () => 'nope',
    });
    await expect(mux.deleteAsset('bad')).rejects.toThrow('HTTP 500');
  });
});
