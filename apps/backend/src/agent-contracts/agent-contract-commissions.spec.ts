import {
  AgentContractCommissionService,
  percentLabel,
} from './agent-contract-commissions';
import { AGENT_CONTRACT_TEMPLATES } from './agent-contract-templates';
import { buildAgentContractFormFields } from './boldsign-agent-form-fields';

const markets = [
  ['CM', 'XAF'],
  ['GA', 'XAF'],
  ['CA', 'CAD'],
  ['CD', 'CDF'],
  ['TG', 'XOF'],
  ['BJ', 'XOF'],
  ['CI', 'XOF'],
  ['PH', 'PHP'],
  ['FR', 'EUR'],
] as const;

const cases = markets.flatMap(([country, currency]) =>
  Object.values(AGENT_CONTRACT_TEMPLATES).flatMap((template) =>
    [true, false].map((stored) => ({
      country,
      currency,
      template: template.key,
      stored,
    }))
  )
);

describe('AgentContractCommissionService', () => {
  it('prints short percentage labels for delivery fields', () => {
    expect(percentLabel(80)).toBe('80%');
    expect(percentLabel(10)).toBe('10%');
    expect(percentLabel(1)).toBe('1%');
  });

  it.each(cases)(
    'fills 10% of net profit for $country ($currency), $template, stored grid: $stored',
    async ({ country, currency, template, stored }) => {
      const hasura = {
        executeQuery: jest
          .fn()
          .mockResolvedValueOnce({
            supported_country_states: [{ currency_code: currency }],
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
            flagCountry: [{ boolean_value: false, status: 'active' }],
            representative_commission_grids: stored
              ? [{ base_percent: '10.00' }]
              : [],
          }),
      };
      const service = new AgentContractCommissionService(hasura as never);
      const labels = await service.labelsFor(country);
      expect(labels).toEqual({
        repCommission: '10',
        deliveryBase: '80%',
        revenuePerKm: '75%',
      });
      expect(hasura.executeQuery.mock.calls[1][1]).toEqual(
        expect.objectContaining({ currency })
      );
      expect(String(hasura.executeQuery.mock.calls[1][0])).not.toContain(
        'sale_only_commission_percent'
      );
      const fields = buildAgentContractFormFields(template, labels);
      const commission = fields.filter(
        (field) => field.id === 'rep_commission'
      );
      expect(commission).toEqual([{ id: 'rep_commission', value: '10' }]);
      // Both templates supply the percent sign in clause 4.1.
      expect(commission[0].value + '%').toBe('10%');
    }
  );

  it.each([null, '', 'invalid', -1])(
    'uses 10 when the stored grid value is %p',
    async (value) => {
      const hasura = {
        executeQuery: jest
          .fn()
          .mockResolvedValueOnce({
            supported_country_states: [{ currency_code: 'CAD' }],
          })
          .mockResolvedValueOnce({
            representative_commission_grids: [{ base_percent: value }],
          }),
      };
      const service = new AgentContractCommissionService(hasura as never);
      await expect(service.labelsFor('CA')).resolves.toEqual(
        expect.objectContaining({ repCommission: '10' })
      );
    }
  );

  it('uses the configured portfolio grid rate', async () => {
    const hasura = {
      executeQuery: jest
        .fn()
        .mockResolvedValueOnce({
          supported_country_states: [{ currency_code: 'CAD' }],
        })
        .mockResolvedValueOnce({
          representative_commission_grids: [{ base_percent: 12.5 }],
        }),
    };
    const service = new AgentContractCommissionService(hasura as never);
    await expect(service.labelsFor('CA')).resolves.toEqual(
      expect.objectContaining({ repCommission: '12.5' })
    );
  });

  it.each(Object.values(AGENT_CONTRACT_TEMPLATES))(
    'fills 10 for $key when the lookup fails',
    async (template) => {
      const hasura = {
        executeQuery: jest.fn().mockRejectedValue(new Error('unavailable')),
      };
      const service = new AgentContractCommissionService(hasura as never);
      const labels = await service.labelsFor('CD');
      expect(labels).toEqual({
        repCommission: '10',
        deliveryBase: '80%',
        revenuePerKm: '80%',
      });
      expect(buildAgentContractFormFields(template.key, labels)).toContainEqual(
        {
          id: 'rep_commission',
          value: '10',
        }
      );
    }
  );

  it.each(Object.values(AGENT_CONTRACT_TEMPLATES))(
    'normalizes the commission field for $key',
    (template) => {
      for (const value of ['10', '10%', '10 %', '10% %', '', undefined]) {
        const fields = buildAgentContractFormFields(template.key, {
          repCommission: value,
        });
        expect(fields.filter((field) => field.id === 'rep_commission')).toEqual(
          [{ id: 'rep_commission', value: '10' }]
        );
      }
    }
  );
});
