import { beforeEach, describe, expect, it, vi } from 'vitest';

const getList = vi.fn();
vi.mock('../../services/agentApi', () => ({
  agentApi: { orders: { getList: (...args: unknown[]) => getList(...args) } },
}));
vi.mock('../../stores/RootStore', () => ({ useStore: () => ({}) }));

import {
  ACTIVE_AGENT_ORDERS_FILTER,
  fetchAgentHasCompletedDelivery,
} from '../useAgentOrders';
import { TERMINAL_ORDER_STATUSES } from '../../utils/orderListGrouping';

describe('agent Home loads only what it renders', () => {
  beforeEach(() => getList.mockReset());

  it('asks the server for orders still in play only', () => {
    expect(JSON.parse(ACTIVE_AGENT_ORDERS_FILTER)).toEqual({
      current_status: { _nin: [...TERMINAL_ORDER_STATUSES] },
    });
  });

  it('checks "first delivery done" with a one-row probe on valid statuses', async () => {
    getList.mockResolvedValue({ success: true, orders: [{ id: 'o1' }] });
    await expect(fetchAgentHasCompletedDelivery()).resolves.toBe(true);
    const [filters, limit] = getList.mock.calls[0];
    expect(limit).toBe(1);
    expect(JSON.parse(filters)).toEqual({
      current_status: { _in: ['delivered', 'complete'] },
    });
  });

  it('reports false when the agent has no finished delivery', async () => {
    getList.mockResolvedValue({ success: true, orders: [] });
    await expect(fetchAgentHasCompletedDelivery()).resolves.toBe(false);
  });
});
