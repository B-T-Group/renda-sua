import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./apiClient', () => ({
  api: { get: vi.fn().mockResolvedValue({ success: true, orders: [] }), post: vi.fn() },
  apiRequest: vi.fn(),
}));

import { api } from './apiClient';
import { agentApi } from './agentApi';

describe('agentApi.orders.getList', () => {
  beforeEach(() => vi.mocked(api.get).mockClear());

  it('keeps the plain path with no options (full list)', async () => {
    await agentApi.orders.getList();
    expect(api.get).toHaveBeenCalledWith('/orders');
  });

  it('sends filters and limit', async () => {
    await agentApi.orders.getList('{"a":1}', 1);
    expect(api.get).toHaveBeenCalledWith(`/orders?filters=${encodeURIComponent('{"a":1}')}&limit=1`);
  });

  it('sends filters alone', async () => {
    await agentApi.orders.getList('{"a":1}');
    expect(api.get).toHaveBeenCalledWith(`/orders?filters=${encodeURIComponent('{"a":1}')}`);
  });
});
