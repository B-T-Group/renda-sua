import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchProductReel } from './reelsApi';

const apiRequest = vi.fn();
vi.mock('./apiClient', () => ({
  api: {},
  apiRequest: (...args: unknown[]) => apiRequest(...args),
}));
vi.mock('./publicApiClient', () => ({ publicApiGet: vi.fn() }));

const reel = {
  id: 'r1',
  caption: null,
  video_url: 'https://cdn/v.mp4',
  thumbnail_url: 'https://cdn/t.jpg',
  duration_ms: 8000,
  width: 720,
  height: 1280,
  business: { id: 'b1', name: 'Acme' },
};

describe('fetchProductReel', () => {
  beforeEach(() => apiRequest.mockReset());

  it('returns the live reel for the listing', async () => {
    apiRequest.mockResolvedValue({ success: true, data: { reel } });
    await expect(fetchProductReel('inv 1')).resolves.toEqual(reel);
    expect(apiRequest).toHaveBeenCalledWith('/reels/product/inv%201');
  });

  it('returns null when the listing has no live reel', async () => {
    apiRequest.mockResolvedValue({ success: true, data: { reel: null } });
    await expect(fetchProductReel('inv-1')).resolves.toBeNull();
  });

  it('returns null when the reel has no playable video', async () => {
    apiRequest.mockResolvedValue({
      success: true,
      data: { reel: { ...reel, video_url: '' } },
    });
    await expect(fetchProductReel('inv-1')).resolves.toBeNull();
    apiRequest.mockResolvedValue({
      success: true,
      data: { reel: { ...reel, video_url: null } },
    });
    await expect(fetchProductReel('inv-1')).resolves.toBeNull();
  });

  it('returns null when the payload omits the reel', async () => {
    apiRequest.mockResolvedValue({ success: true });
    await expect(fetchProductReel('inv-1')).resolves.toBeNull();
  });
});
