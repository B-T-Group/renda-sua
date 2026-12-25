import {
  AgentContractCommissionService,
  percentLabel,
} from './agent-contract-commissions';

describe('AgentContractCommissionService', () => {
  it('prints short percentage labels', () => {
    expect(percentLabel(80)).toBe('80%');
    expect(percentLabel(10)).toBe('10%');
    expect(percentLabel(1)).toBe('1%');
  });

  it('uses the portfolio grid base percent when the flag and grid apply', async () => {
    const hasura = {
      executeQuery: jest
        .fn()
        .mockResolvedValueOnce({
          supported_country_states: [{ currency_code: 'XAF' }],
        })
        .mockResolvedValueOnce({
          delivery: [
            {
              config_key: 'verified_agent_base_delivery_commission',
              number_value: 80,
            },
            {
              config_key: 'verified_agent_per_km_delivery_commission',
              number_value: 75,
            },
          ],
          saleGlobal: [{ number_value: 1 }],
          flagGlobal: [{ boolean_value: true, status: 'active' }],
          representative_commission_grids: [{ base_percent: 10 }],
        }),
    };
    const service = new AgentContractCommissionService(hasura as never);
    await expect(service.labelsFor('CM')).resolves.toEqual({
      repCommission: '10%',
      deliveryBase: '80%',
      revenuePerKm: '75%',
    });
  });

  it('keeps the legacy 1% sale share when Canada has no CAD grid', async () => {
    const hasura = {
      executeQuery: jest
        .fn()
        .mockResolvedValueOnce({
          supported_country_states: [{ currency_code: 'CAD' }],
        })
        .mockResolvedValueOnce({
          delivery: [],
          saleGlobal: [{ number_value: 1 }],
          flagGlobal: [{ boolean_value: true, status: 'active' }],
          representative_commission_grids: [],
        }),
    };
    const service = new AgentContractCommissionService(hasura as never);
    await expect(service.labelsFor('CA')).resolves.toEqual({
      repCommission: '1%',
      deliveryBase: '80%',
      revenuePerKm: '80%',
    });
  });
});
