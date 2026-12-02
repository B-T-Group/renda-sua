import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchReelsFeedPresence } from './reelsApi';

const publicApiGet = vi.fn();
vi.mock('./publicApiClient', () => ({
  publicApiGet: (...args: unknown[]) => publicApiGet(...args),
}));

describe('fetchReelsFeedPresence', () => {
  beforeEach(() => {
    publicApiGet.mockReset();
  });

  it('returns false without calling the API when country is empty', async () => {
    await expect(fetchReelsFeedPresence('  ')).resolves.toEqual({
      hasContent: false,
    });
    expect(publicApiGet).not.toHaveBeenCalled();
  });

  it('maps the public presence payload', async () => {
    publicApiGet.mockResolvedValue({
      success: true,
      data: { hasContent: true },
    });
    await expect(fetchReelsFeedPresence('cm')).resolves.toEqual({
      hasContent: true,
    });
    expect(publicApiGet).toHaveBeenCalledWith('/reels/feed/presence', {
      country: 'cm',
    });
  });
});
