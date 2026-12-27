import { beforeEach, describe, expect, it, vi } from 'vitest';

const getList = vi.fn();
vi.mock('../../services/agentApi', () => ({
  agentApi: { orders: { getList: (...args: unknown[]) => getList(...args) } },
}));
vi.mock('../../stores/RootStore', () => ({ useStore: () => ({}) }));

import { ACTIVE_AGENT_ORDERS_FILTER } from '../useAgentOrders';
import { TERMINAL_ORDER_STATUSES } from '../../utils/orderListGrouping';

describe('agent Home loads only what it renders', () => {
  beforeEach(() => getList.mockReset());

  it('asks the server for orders still in play only', () => {
    expect(JSON.parse(ACTIVE_AGENT_ORDERS_FILTER)).toEqual({
      current_status: { _nin: [...TERMINAL_ORDER_STATUSES] },
    });
  });
});
