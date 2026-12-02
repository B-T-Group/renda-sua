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
});
