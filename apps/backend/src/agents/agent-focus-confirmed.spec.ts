import { explicitFocusConfirmedAt } from './agent-focus.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';

const configService = {
  get: (key: string) =>
    key === 'hasura'
      ? { endpoint: 'http://localhost:8080/v1/graphql', adminSecret: 'test' }
      : undefined,
};

describe('explicitFocusConfirmedAt', () => {
  const now = new Date('2026-12-04T15:00:00.000Z');

  it.each(['delivery', 'commercial', 'both'])('stamps an explicit %s pick', (focus) => {
    expect(explicitFocusConfirmedAt(focus, now)).toBe('2026-12-04T15:00:00.000Z');
  });

  it.each([undefined, null, '', 'recruiting', 'BOTH'])(
    'leaves %p unconfirmed so the app asks once',
    (raw) => {
      expect(explicitFocusConfirmedAt(raw, now)).toBeNull();
    }
  );
});

describe('HasuraSystemService.updateAgentFocus', () => {
  function serviceWithSpy() {
    const service = new HasuraSystemService(configService as never);
    const executeMutation = jest.spyOn(service, 'executeMutation').mockResolvedValue({
      update_agents_by_pk: {
        id: 'agent-1',
        focus: 'commercial',
        is_available: false,
        focus_confirmed_at: '2026-12-04T15:00:00.000Z',
      },
    });
    return { service, executeMutation };
  }

  it('marks the focus as confirmed and returns the timestamp', async () => {
    const { service, executeMutation } = serviceWithSpy();
    const agent = await service.updateAgentFocus('agent-1', 'commercial', true);
    const [mutation, variables] = executeMutation.mock.calls[0] as [string, any];
    expect(mutation).toContain('focus_confirmed_at');
    expect(variables.set).toEqual({
      focus: 'commercial',
      is_available: false,
      focus_confirmed_at: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(variables.set.focus_confirmed_at))).toBe(false);
    expect(agent?.focus_confirmed_at).toBe('2026-12-04T15:00:00.000Z');
  });

  it('keeps availability untouched when not going offline', async () => {
    const { service, executeMutation } = serviceWithSpy();
    await service.updateAgentFocus('agent-1', 'delivery', false);
    const variables = executeMutation.mock.calls[0][1] as any;
    expect(variables.set).not.toHaveProperty('is_available');
    expect(variables.set.focus).toBe('delivery');
    expect(variables.set.focus_confirmed_at).toEqual(expect.any(String));
  });
});

describe('HasuraSystemService.insertUserWithPersonas agent focus', () => {
  function serviceWithInsertSpy() {
    const service = new HasuraSystemService(configService as never);
    const executeMutation = jest.spyOn(service, 'executeMutation').mockResolvedValue({
      insert_users_one: {
        id: 'user-1',
        first_name: 'Ada',
        last_name: 'Lovelace',
        user_type_id: 'agent',
        agent: { id: 'agent-1', focus: 'delivery' },
      },
    });
    return { service, executeMutation };
  }

  it('stamps focus_confirmed_at when signup sends a focus', async () => {
    const { service, executeMutation } = serviceWithInsertSpy();
    await service.insertUserWithPersonas({
      first_name: 'Ada',
      last_name: 'Lovelace',
      personas: ['agent'],
      agent_focus: 'delivery',
    });
    const [mutation, variables] = executeMutation.mock.calls[0] as [string, any];
    expect(mutation).toContain('focus_confirmed_at: $agent_focus_confirmed_at');
    expect(variables.agent_focus_confirmed_at).toEqual(expect.any(String));
  });

  it('leaves focus unconfirmed when signup sends no focus', async () => {
    const { service, executeMutation } = serviceWithInsertSpy();
    await service.insertUserWithPersonas({
      first_name: 'Ada',
      last_name: 'Lovelace',
      personas: ['agent'],
    });
    const [mutation, variables] = executeMutation.mock.calls[0] as [string, any];
    expect(mutation).not.toContain('$agent_focus_confirmed_at');
    expect(variables.agent_focus).toBe('both');
    expect(variables.agent_focus_confirmed_at).toBeUndefined();
  });
});
