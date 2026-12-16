import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('./apiClient', () => ({
  api: { get, post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  resolveApiUrl: (path: string) => `https://api.test${path}`,
}));

import { businessApi, PAGE_DATA_INCLUDE } from './businessApi';

describe('businessApi.catalog.getPageData', () => {
  beforeEach(() => get.mockReset());

  it('asks for items and locations only, never the storefront-wide available_items', async () => {
    get.mockResolvedValue({ success: true, data: { items: [], business_locations: [] } });
    await businessApi.catalog.getPageData();
    expect(get).toHaveBeenCalledTimes(1);
    const url = String(get.mock.calls[0][0]);
    expect(url).toBe('/business-items/page-data?include=items,locations');
    expect(PAGE_DATA_INCLUDE.split(',')).not.toContain('available_items');
  });

  it('keeps the rejection reason the server adds to declined items', async () => {
    get.mockResolvedValue({
      success: true,
      data: {
        items: [
          { id: 'a', name: 'Lamp', moderation_status: 'rejected', rejection_reason: 'Photo is blurry' },
        ],
        business_locations: [],
      },
    });
    const res = await businessApi.catalog.getPageData();
    expect(res.data.items[0].rejection_reason).toBe('Photo is blurry');
  });
});
