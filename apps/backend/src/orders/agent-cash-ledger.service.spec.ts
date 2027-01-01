import { HttpException } from '@nestjs/common';
import { AgentCashLedgerService } from './agent-cash-ledger.service';
import { computeCashAtDeliveryBreakdown } from './cash-at-delivery.util';

describe('AgentCashLedgerService', () => {
  const makeService = () => {
    const hasuraSystemService = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn(),
    };
    const service = new AgentCashLedgerService(hasuraSystemService as any);
    return { service, hasuraSystemService };
  };

  it('resolves Cash at Delivery max order amount with country > currency > fallback precedence', async () => {
    const { service, hasuraSystemService } = makeService();
    hasuraSystemService.executeQuery.mockResolvedValueOnce({
      application_configurations: [
        { config_key: 'cash_at_delivery_max_order_amount_xaf', country_code: null, number_value: 25000 },
        { config_key: 'cash_at_delivery_max_order_amount_xaf', country_code: 'GA', number_value: 30000 },
      ],
    });
    expect(await service.getMaxOrderAmount('XAF', 'GA')).toBe(30000);

    hasuraSystemService.executeQuery.mockResolvedValueOnce({
      application_configurations: [
        { config_key: 'cash_at_delivery_max_order_amount_xaf', country_code: null, number_value: 25000 },
      ],
    });
    expect(await service.getMaxOrderAmount('XAF', 'CM')).toBe(25000);
  });

  it('uses currency-specific owed limit from application_configurations when set', async () => {
    const { service, hasuraSystemService } = makeService();
    hasuraSystemService.executeQuery.mockResolvedValueOnce({
      application_configurations: [
        { config_key: 'agent_cash_owed_limit_xaf', number_value: 75000 },
        { config_key: 'agent_cash_owed_limit', number_value: 50000 },
      ],
    });
    expect(await service.getOwedLimit('XAF')).toBe(75000);
  });

  it('blocks agents at or above owed limit in assertAgentUnderOwedLimit', async () => {
    const { service, hasuraSystemService } = makeService();
    hasuraSystemService.executeQuery
      .mockResolvedValueOnce({
        agent_cash_balances_by_pk: {
          agent_id: 'agent-1',
          currency: 'XAF',
          owed_balance: 50000,
          updated_at: '2026-12-31T10:00:00Z',
        },
      })
      .mockResolvedValueOnce({
        application_configurations: [
          { config_key: 'agent_cash_owed_limit_xaf', number_value: 50000 },
        ],
      });

    await expect(
      service.assertAgentUnderOwedLimit('agent-1', 'XAF')
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('returns blocked agent IDs in one batched query', async () => {
    const { service, hasuraSystemService } = makeService();
    hasuraSystemService.executeQuery
      .mockResolvedValueOnce({
        application_configurations: [
          { config_key: 'agent_cash_owed_limit_xaf', number_value: 50000 },
        ],
      })
      .mockResolvedValueOnce({
        agent_cash_balances: [{ agent_id: 'agent-2', owed_balance: 55000 }],
      });

    const blocked = await service.getBlockedAgentIds(['agent-1', 'agent-2'], 'XAF');
    expect(blocked.has('agent-1')).toBe(false);
    expect(blocked.has('agent-2')).toBe(true);
  });

  it('records delivery_owed idempotently with deterministic key', async () => {
    const { service, hasuraSystemService } = makeService();
    hasuraSystemService.executeMutation.mockResolvedValueOnce({
      insert_agent_cash_ledger_one: { id: 'entry-1' },
    });
    const breakdown = computeCashAtDeliveryBreakdown({
      currency: 'XAF',
      totalAmount: 12500,
      businessNetTotal: 10000,
      commissionAmount: 700,
      serviceFee: 300,
      baseDeliveryFee: 1000,
      perKmDeliveryFee: 500,
      agentDeliveryPay: 1200,
    });
    const res = await service.recordDeliveryOwed({
      agentId: 'agent-1',
      orderId: 'order-1',
      breakdown,
      recordedByUserId: 'user-agent-1',
    });
    expect(res).toEqual({ inserted: true, entryId: 'entry-1' });
    expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('insert_agent_cash_ledger_one'),
      expect.objectContaining({
        object: expect.objectContaining({
          entry_type: 'delivery_owed',
          amount: 1300,
          idempotency_key: 'cash_delivery_owed:order-1',
        }),
      })
    );
  });

  it('credits the refusal reimbursement to the agent wallet through the atomic function', async () => {
    const { service, hasuraSystemService } = makeService();
    hasuraSystemService.executeMutation.mockResolvedValueOnce({
      reimburse_failed_cash_delivery: [
        { id: 'entry-refusal', amount: 10000, reference_id: 'order-2' },
      ],
    });
    const res = await service.recordRefusalReimbursement({
      agentId: 'agent-1',
      orderId: 'order-2',
      currency: 'XAF',
      merchantCashPaid: 10000,
      recordedByUserId: 'user-agent-1',
    });
    expect(res).toEqual({ inserted: true, entryId: 'entry-refusal' });
    expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        args: expect.objectContaining({
          agent_id: 'agent-1',
          order_id: 'order-2',
          merchant_cash_paid: 10000,
        }),
      })
    );
  });

  it('records a refusal reimbursement only up to the amount due', async () => {
    const { service, hasuraSystemService } = makeService();
    const mockBalance = (owed: number) => {
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('GetAgentCashBalance')) {
          return {
            agent_cash_balances_by_pk: {
              agent_id: 'agent-1',
              currency: 'XAF',
              owed_balance: owed,
              updated_at: '2026-12-31T12:00:00Z',
            },
          };
        }
        return {
          application_configurations: [
            { config_key: 'agent_cash_owed_limit_xaf', number_value: 50000 },
          ],
        };
      });
    };

    await expect(
      service.recordReimbursementPaid({
        agentId: 'agent-1',
        currency: 'XAF',
        amount: 0,
        recordedByUserId: 'admin-1',
      })
    ).rejects.toBeInstanceOf(HttpException);

    mockBalance(0);
    await expect(
      service.recordReimbursementPaid({
        agentId: 'agent-1',
        currency: 'XAF',
        amount: 1000,
        recordedByUserId: 'admin-1',
      })
    ).rejects.toThrow('Agent does not have a reimbursement due balance');

    mockBalance(-1000);
    await expect(
      service.recordReimbursementPaid({
        agentId: 'agent-1',
        currency: 'XAF',
        amount: 1001,
        recordedByUserId: 'admin-1',
      })
    ).rejects.toThrow('exceeds reimbursement due');
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();

    mockBalance(-1000);
    hasuraSystemService.executeMutation.mockResolvedValueOnce({
      insert_agent_cash_ledger_one: { id: 'reimburse-1' },
    });
    const res = await service.recordReimbursementPaid({
      agentId: 'agent-1',
      currency: 'xaf',
      amount: 1000,
      recordedByUserId: 'admin-1',
      idempotencyKey: 'cash_reimbursement:fixed',
    });
    expect(res.inserted).toBe(true);
    expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        object: expect.objectContaining({
          entry_type: 'reimbursement_paid',
          amount: 1000,
          currency: 'XAF',
          idempotency_key: 'cash_reimbursement:fixed',
        }),
      })
    );
  });

  it('records partial remittance received by ops and rejects non-positive amounts', async () => {
    const { service, hasuraSystemService } = makeService();
    await expect(
      service.recordRemittanceReceived({
        agentId: 'agent-1',
        currency: 'XAF',
        amount: 0,
        recordedByUserId: 'admin-1',
      })
    ).rejects.toBeInstanceOf(HttpException);

    hasuraSystemService.executeMutation.mockResolvedValueOnce({
      insert_agent_cash_ledger_one: { id: 'remit-1' },
    });
    hasuraSystemService.executeQuery
      .mockResolvedValueOnce({
        agent_cash_balances_by_pk: {
          agent_id: 'agent-1',
          currency: 'XAF',
          owed_balance: 5000,
          updated_at: '2026-12-31T12:00:00Z',
        },
      })
      .mockResolvedValueOnce({
        application_configurations: [
          { config_key: 'agent_cash_owed_limit_xaf', number_value: 50000 },
        ],
      });

    const res = await service.recordRemittanceReceived({
      agentId: 'agent-1',
      currency: 'XAF',
      amount: 10000,
      reference: 'MOMO-REF-123',
      recordedByUserId: 'admin-1',
    });
    expect(res.inserted).toBe(true);
    expect(res.balance.owed_balance).toBe(5000);
    expect(res.balance.blocked).toBe(false);
  });
});
