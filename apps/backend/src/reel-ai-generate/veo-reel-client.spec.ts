import { VideoGenerationError } from './video-generation/video-generation.error';
import { VeoReelClient } from './veo-reel-client';
import axios from 'axios';

jest.mock('axios', () => {
  const actual = jest.requireActual('axios');
  return {
    ...actual,
    post: jest.fn(),
    get: jest.fn(),
  };
});

describe('VeoReelClient', () => {
  const config = {
    get: jest.fn(() => ({ apiKey: 'test-key' })),
  };
  const client = new VeoReelClient(config as never);

  const startParams = {
    model: 'gemini-omni-1.2-flash',
    prompt: 'Product ad',
    images: [
      { imageBase64: 'abc', mimeType: 'image/jpeg' },
      { imageBase64: 'def', mimeType: 'image/jpeg' },
    ],
    aspectRatio: '9:16',
    resolution: '720p',
    durationSeconds: 8,
    personGeneration: 'allow_adult' as const,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    config.get.mockReturnValue({ apiKey: 'test-key' });
  });

  it('starts a background Omni interaction with image inputs', async () => {
    (axios.post as jest.Mock).mockResolvedValue({
      data: { id: 'v1_interaction-1', status: 'in_progress' },
    });

    await expect(client.startImageToVideo(startParams)).resolves.toBe(
      'v1_interaction-1'
    );

    const [url, body] = (axios.post as jest.Mock).mock.calls[0];
    expect(url).toContain('/interactions');
    expect(body.model).toBe('gemini-omni-1.2-flash');
    expect(body.background).toBe(true);
    expect(body.store).toBe(true);
    expect(body.input).toEqual([
      { type: 'image', data: 'abc', mime_type: 'image/jpeg' },
      { type: 'image', data: 'def', mime_type: 'image/jpeg' },
      { type: 'text', text: 'Product ad' },
    ]);
    // third image would be dropped by VEO_MAX_REFERENCE_IMAGES=2
    // third image would be dropped by VEO_MAX_REFERENCE_IMAGES=2
    expect(body.response_format).toMatchObject({
      type: 'video',
      delivery: 'uri',
      duration: '8s',
      aspect_ratio: '9:16',
    });
    expect(body.generation_config.video_config.task).toBe('image_to_video');
  });

  it('sends only the first two photos when Omni is given three', async () => {
    (axios.post as jest.Mock).mockResolvedValue({
      data: { id: 'v1_interaction-2', status: 'in_progress' },
    });

    await client.startImageToVideo({
      ...startParams,
      images: [
        { imageBase64: 'one', mimeType: 'image/jpeg' },
        { imageBase64: 'two', mimeType: 'image/png' },
        { imageBase64: 'three', mimeType: 'image/webp' },
      ],
    });

    const body = (axios.post as jest.Mock).mock.calls[0][1];
    expect(body.input.filter((item: { type: string }) => item.type === 'image')).toEqual([
      { type: 'image', data: 'one', mime_type: 'image/jpeg' },
      { type: 'image', data: 'two', mime_type: 'image/png' },
    ]);
    expect(JSON.stringify(body.input)).not.toContain('three');
  });

  it('refuses to start when there is no product photo', async () => {
    await expect(
      client.startImageToVideo({ ...startParams, images: [] })
    ).rejects.toMatchObject({
      category: 'INVALID_REQUEST',
      provider: 'google',
      retryable: false,
    });
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('maps quota wording on 429 to QUOTA_EXCEEDED and auth or outages apart from it', async () => {
    const cases: Array<[number, string | undefined, string, boolean]> = [
      [429, 'Quota exceeded', 'QUOTA_EXCEEDED', true],
      [429, 'resource_exhausted', 'QUOTA_EXCEEDED', true],
      [403, 'permission denied', 'AUTHENTICATION_ERROR', false],
      [500, 'internal', 'PROVIDER_UNAVAILABLE', true],
      [500, 'insufficient credit', 'QUOTA_EXCEEDED', true],
      [400, 'Model is not supported', 'UNSUPPORTED_CONFIGURATION', false],
      [408, undefined, 'TIMEOUT', true],
    ];
    for (const [status, message, category, retryable] of cases) {
      (axios.post as jest.Mock).mockRejectedValueOnce({
        isAxiosError: true,
        response: {
          status,
          data: message ? { error: { message } } : {},
        },
      });
      await expect(client.startImageToVideo(startParams)).rejects.toMatchObject({
        category,
        retryable,
        provider: 'google',
      });
    }
  });

  it('fails closed when Omni returns no interaction id or the API key is blank', async () => {
    (axios.post as jest.Mock).mockResolvedValueOnce({ data: { id: '   ' } });
    await expect(client.startImageToVideo(startParams)).rejects.toMatchObject({
      category: 'UNKNOWN_PROVIDER_ERROR',
      message: 'Omni did not return an interaction id',
    });

    config.get.mockReturnValueOnce({ apiKey: '   ' });
    await expect(client.startImageToVideo(startParams)).rejects.toMatchObject({
      category: 'AUTHENTICATION_ERROR',
      provider: 'google',
      retryable: false,
    });
  });

  it('keeps a non-axios failure message', async () => {
    (axios.post as jest.Mock).mockRejectedValueOnce(new Error('socket hang up'));
    await expect(client.startImageToVideo(startParams)).rejects.toMatchObject({
      category: 'UNKNOWN_PROVIDER_ERROR',
      message: 'socket hang up',
      provider: 'google',
    });

    (axios.post as jest.Mock).mockRejectedValueOnce('nope');
    await expect(client.startImageToVideo(startParams)).rejects.toMatchObject({
      message: 'nope',
      category: 'UNKNOWN_PROVIDER_ERROR',
    });
  });

  it('maps Google 400 to INVALID_REQUEST VideoGenerationError', async () => {
    (axios.post as jest.Mock).mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 400,
        data: { error: { message: 'Invalid duration' } },
      },
    });

    await expect(client.startImageToVideo(startParams)).rejects.toMatchObject({
      category: 'INVALID_REQUEST',
      retryable: false,
      provider: 'google',
    });
  });

  it('maps Google 429 to RATE_LIMITED', async () => {
    (axios.post as jest.Mock).mockRejectedValue({
      isAxiosError: true,
      response: { status: 429, data: {} },
    });

    try {
      await client.startImageToVideo(startParams);
      fail('expected error');
    } catch (error: any) {
      expect(error).toBeInstanceOf(VideoGenerationError);
      expect(error.category).toBe('RATE_LIMITED');
      expect(error.retryable).toBe(true);
    }
  });

  it('maps billing 402 to QUOTA_EXCEEDED', async () => {
    (axios.post as jest.Mock).mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 402,
        data: { error: { message: 'Credit balance too low' } },
      },
    });

    await expect(client.startImageToVideo(startParams)).rejects.toMatchObject({
      category: 'QUOTA_EXCEEDED',
      provider: 'google',
    });
  });

  it('polls interaction status and extracts video uri', async () => {
    (axios.get as jest.Mock).mockResolvedValue({
      data: {
        id: 'v1_job',
        status: 'completed',
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'video',
                mime_type: 'video/mp4',
                uri: 'https://generativelanguage.googleapis.com/v1beta/files/x:download?alt=media',
              },
            ],
          },
        ],
      },
    });

    await expect(client.getOperation('v1_job')).resolves.toEqual({
      name: 'v1_job',
      done: true,
      videoUri:
        'https://generativelanguage.googleapis.com/v1beta/files/x:download?alt=media',
    });
  });

  it('reports in_progress while Omni is still generating', async () => {
    (axios.get as jest.Mock).mockResolvedValue({
      data: { id: 'v1_job', status: 'in_progress' },
    });
    await expect(client.getOperation('v1_job')).resolves.toEqual({
      name: 'v1_job',
      done: false,
    });
  });

  it('leaves queued and pending jobs running', async () => {
    for (const status of ['queued', 'PENDING']) {
      (axios.get as jest.Mock).mockResolvedValueOnce({
        data: { id: 'v1_job', status },
      });
      await expect(client.getOperation('v1_job')).resolves.toEqual({
        name: 'v1_job',
        done: false,
      });
    }
  });

  it('finishes cancelled and failed jobs and trims the provider message', async () => {
    (axios.get as jest.Mock).mockResolvedValueOnce({
      data: { status: 'cancelled', error: { message: '  stopped  ' } },
    });
    await expect(client.getOperation('v1_job')).resolves.toEqual({
      name: 'v1_job',
      done: true,
      error: { message: 'stopped' },
    });

    (axios.get as jest.Mock).mockResolvedValueOnce({
      data: { status: 'failed', error: { message: '   ' } },
    });
    await expect(client.getOperation('v1_job')).resolves.toEqual({
      name: 'v1_job',
      done: true,
      error: { message: 'Omni interaction failed' },
    });
  });

  it('accepts a video on an unknown status and skips a blank uri', async () => {
    (axios.get as jest.Mock).mockResolvedValueOnce({
      data: {
        status: 'SUCCEEDED',
        steps: [
          {
            content: [
              { type: 'video', uri: '   ' },
              { type: 'text', uri: 'https://cdn/not-a-video.mp4' },
              { type: 'video', uri: '  https://cdn/reel.mp4  ' },
            ],
          },
        ],
      },
    });
    await expect(client.getOperation('v1_job')).resolves.toEqual({
      name: 'v1_job',
      done: true,
      videoUri: 'https://cdn/reel.mp4',
    });
  });

  it('fails a finished interaction that has no video uri', async () => {
    (axios.get as jest.Mock).mockResolvedValueOnce({
      data: { status: 'completed', steps: [{ content: [{ type: 'video', uri: '  ' }] }] },
    });
    await expect(client.getOperation('v1_job')).resolves.toEqual({
      name: 'v1_job',
      done: true,
      error: { message: 'Omni generation returned no video' },
    });
  });
});
