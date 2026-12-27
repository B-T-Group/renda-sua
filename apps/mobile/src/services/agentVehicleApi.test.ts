import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  get: vi.fn(),
  mutate: vi.fn(),
  getAccessToken: vi.fn(),
  refreshAccessToken: vi.fn(),
  envListener: null as null | (() => void),
}));

vi.mock('@apollo/client', () => ({
  gql: (parts: TemplateStringsArray) => parts.join(''),
}));
vi.mock('./apiClient', () => ({
  api: { get: (...args: unknown[]) => m.get(...args) },
}));
vi.mock('./apolloClient', () => ({
  client: { mutate: (...args: unknown[]) => m.mutate(...args) },
}));
vi.mock('./auth0DirectService', () => ({
  default: {
    getAccessToken: () => m.getAccessToken(),
    refreshAccessToken: (...args: unknown[]) => m.refreshAccessToken(...args),
  },
}));
vi.mock('../utils/jwtHasura', () => ({
  tokenAllowsHasuraRole: (token: string, role: string) => token === role,
}));
vi.mock('../config/envSwitch', () => ({
  registerEnvChangeListener: (listener: () => void) => {
    m.envListener = listener;
  },
}));

import { getVehicleTypes, saveAgentVehicle } from './agentVehicleApi';

beforeEach(() => {
  m.envListener?.();
  m.get
    .mockReset()
    .mockResolvedValue({
      success: true,
      vehicle_types: [{ id: 'van', comment: 'Van' }],
    });
  m.mutate.mockReset().mockResolvedValue({
    data: { update_agents_by_pk: { id: 'agent-1', vehicle_type_id: 'van' } },
  });
  m.getAccessToken.mockReset().mockResolvedValue('agent');
  m.refreshAccessToken.mockReset().mockResolvedValue({ access_token: 'agent' });
});

describe('agentVehicleApi', () => {
  it('shares one request and caches vehicle types until the environment changes', async () => {
    await Promise.all([getVehicleTypes(), getVehicleTypes()]);
    await getVehicleTypes();
    expect(m.get).toHaveBeenCalledTimes(1);
    expect(m.get).toHaveBeenCalledWith('/vehicle_types');
    m.envListener?.();
    await getVehicleTypes();
    expect(m.get).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failed vehicle request', async () => {
    m.get.mockRejectedValueOnce(new Error('network'));
    await expect(getVehicleTypes()).rejects.toThrow('network');
    await expect(getVehicleTypes()).resolves.toEqual([
      { id: 'van', comment: 'Van' },
    ]);
    expect(m.get).toHaveBeenCalledTimes(2);
  });

  it('saves the vehicle with the agent role', async () => {
    await expect(saveAgentVehicle('agent-1', 'van')).resolves.toBe('van');
    expect(m.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { id: 'agent-1', vehicleTypeId: 'van' },
        context: { headers: { 'x-hasura-role': 'agent' } },
      })
    );
  });

  it('refreshes a session that does not yet include the agent role', async () => {
    m.getAccessToken.mockResolvedValue('client');
    await expect(saveAgentVehicle('agent-1', 'van')).resolves.toBe('van');
    expect(m.refreshAccessToken).toHaveBeenCalledWith({
      active_persona: 'agent',
    });
  });

  it('rejects an update that did not save the vehicle', async () => {
    m.mutate.mockResolvedValue({ data: { update_agents_by_pk: null } });
    await expect(saveAgentVehicle('agent-1', 'van')).rejects.toThrow(
      'Failed to save vehicle'
    );
  });
});
