import { AssistantAdminToolsService } from './assistant-admin-tools.service';
import type { AssistantIdentity } from './assistant.types';

describe('AssistantAdminToolsService', () => {
  const hasura = { executeQuery: jest.fn() };
  const service = new AssistantAdminToolsService(hasura as any);

  const admin: AssistantIdentity = {
    isVerified: true,
    userId: 'admin-1',
    firstName: 'Sam',
    preferredLanguage: 'en',
    market: { country_code: 'CM' },
    country: 'CM',
    phoneE164: null,
    accountType: 'business',
    clientId: null,
    businessId: 'b1',
    canAccessPlatformStats: true,
  };

  const nonAdmin: AssistantIdentity = {
    ...admin,
    canAccessPlatformStats: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('registers admin tools only when canAccessPlatformStats is true', () => {
    const names = service.tools(admin).map((t) => t.toolSpec?.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'get_admin_growth_summary',
        'get_admin_platform_metrics',
        'get_admin_top_agents',
        'get_admin_markets',
      ])
    );
    expect(service.tools(nonAdmin)).toEqual([]);
  });

  it('refuses admin tools without platform stats access', async () => {
    const result = await service.run('get_admin_growth_summary', {}, nonAdmin);
    expect(result.content).toMatch(/not available/i);
    expect(hasura.executeQuery).not.toHaveBeenCalled();
  });

  it('returns growth summary with period counts and current totals', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        businesses_aggregate: { aggregate: { count: 4 } },
        clients_aggregate: { aggregate: { count: 12 } },
        agents_aggregate: { aggregate: { count: 3 } },
        items_aggregate: { aggregate: { count: 20 } },
        rental_items_aggregate: { aggregate: { count: 2 } },
      })
      .mockResolvedValueOnce({
        businesses_aggregate: { aggregate: { count: 100 } },
        clients_aggregate: { aggregate: { count: 500 } },
        agents_aggregate: { aggregate: { count: 40 } },
      });

    const result = await service.run(
      'get_admin_growth_summary',
      { period: 'last_7_days', country_code: 'CM' },
      admin
    );
    const payload = JSON.parse(result.content);
    expect(payload.period).toBe('last_7_days');
    expect(payload.countryCode).toBe('CM');
    expect(payload.newInPeriod).toEqual({
      businesses: 4,
      clients: 12,
      agents: 3,
      saleItems: 20,
      rentalItems: 2,
    });
    expect(payload.currentTotals).toEqual({
      businesses: 100,
      clients: 500,
      agents: 40,
    });
  });

  it('omits empty aggregate arguments when no country is set', async () => {
    hasura.executeQuery.mockResolvedValue({
      businesses_aggregate: { aggregate: { count: 1 } },
      clients_aggregate: { aggregate: { count: 1 } },
      agents_aggregate: { aggregate: { count: 1 } },
      items_aggregate: { aggregate: { count: 0 } },
      rental_items_aggregate: { aggregate: { count: 0 } },
    });
    await service.run('get_admin_growth_summary', { period: 'all_time' }, admin);
    const totalsQuery = String(hasura.executeQuery.mock.calls[1][0]);
    expect(totalsQuery).toContain('businesses_aggregate {');
    expect(totalsQuery).not.toContain('aggregate()');
  });

  it('ranks top referral agents', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        businesses: [
          { referred_by_agent_id: 'a2' },
          { referred_by_agent_id: 'a1' },
          { referred_by_agent_id: 'a1' },
        ],
      })
      .mockResolvedValueOnce({
        agents: [
          {
            id: 'a1',
            agent_code: 'AA1111',
            user: { first_name: 'Ann', last_name: 'Lee' },
          },
          {
            id: 'a2',
            agent_code: 'BB2222',
            user: { first_name: 'Bo', last_name: 'Kim' },
          },
        ],
      });

    const result = await service.run(
      'get_admin_top_agents',
      { metric: 'business_referrals', limit: 5 },
      admin
    );
    const payload = JSON.parse(result.content);
    expect(payload.metric).toBe('business_referrals');
    expect(payload.agents[0]).toMatchObject({
      agentId: 'a1',
      agentCode: 'AA1111',
      firstName: 'Ann',
      count: 2,
    });
    expect(payload.agents[1].agentId).toBe('a2');
  });

  it('lists admin markets', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      supported_country_states: [
        { country_code: 'CM', country_name: 'Cameroon' },
        { country_code: 'GA', country_name: 'Gabon' },
      ],
    });
    const result = await service.run('get_admin_markets', {}, admin);
    expect(JSON.parse(result.content).markets).toEqual([
      { countryCode: 'CM', countryName: 'Cameroon' },
      { countryCode: 'GA', countryName: 'Gabon' },
    ]);
  });
});
