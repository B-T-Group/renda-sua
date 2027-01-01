import { HttpStatus } from '@nestjs/common';
import { CashAtDeliveryAgentController } from './cash-at-delivery-agent.controller';

describe('CashAtDeliveryAgentController', () => {
  const ledgerService = {
    getAgentBalances: jest.fn(),
    getAgentLedger: jest.fn(),
  };
  const hasuraUserService = { getUser: jest.fn() };
  const controller = new CashAtDeliveryAgentController(
    hasuraUserService as any,
    ledgerService as any
  );

  beforeEach(() => {
    jest.clearAllMocks();
    ledgerService.getAgentBalances.mockResolvedValue([{ currency: 'XAF', owed_balance: 1300 }]);
    ledgerService.getAgentLedger.mockResolvedValue([{ id: 'entry-1' }]);
  });

  it('refuses a non-agent session before reading the ledger', async () => {
    hasuraUserService.getUser.mockResolvedValue({
      id: 'client-user',
      active_persona: 'client',
      client: { id: 'client-1' },
      agent: { id: 'agent-1', is_internal: true },
    });

    await expect(controller.getMyCashLedger()).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
    expect(ledgerService.getAgentBalances).not.toHaveBeenCalled();
    expect(ledgerService.getAgentLedger).not.toHaveBeenCalled();
  });

  it('returns the signed-in agent ledger and clamps a missing limit to 50', async () => {
    hasuraUserService.getUser.mockResolvedValue({
      id: 'agent-user',
      active_persona: 'agent',
      agent: { id: 'agent-1', is_internal: true },
    });

    await expect(controller.getMyCashLedger('XAF')).resolves.toEqual({
      success: true,
      is_internal: true,
      balances: [{ currency: 'XAF', owed_balance: 1300 }],
      entries: [{ id: 'entry-1' }],
    });
    expect(ledgerService.getAgentBalances).toHaveBeenCalledWith('agent-1');
    expect(ledgerService.getAgentLedger).toHaveBeenCalledWith({
      agentId: 'agent-1',
      currency: 'XAF',
      limit: 50,
    });
  });

  it('marks an external agent ledger as not internal', async () => {
    hasuraUserService.getUser.mockResolvedValue({
      id: 'agent-user',
      active_persona: 'agent',
      agent: { id: 'agent-2', is_internal: false },
    });

    await expect(controller.getMyCashLedger(undefined, '12')).resolves.toMatchObject({
      is_internal: false,
    });
    expect(ledgerService.getAgentLedger).toHaveBeenCalledWith({
      agentId: 'agent-2',
      currency: undefined,
      limit: 12,
    });
  });
});
