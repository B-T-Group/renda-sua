import { AssistantAdminToolsService } from './assistant-admin-tools.service';
import type { AssistantIdentity } from './assistant.types';

describe('AssistantAdminToolsService', () => {
  const hasura = { executeQuery: jest.fn() };
  const geo = {
    scopeForUser: jest.fn(),
    usersWhere: jest.fn(),
  };
  const service = new AssistantAdminToolsService(hasura as any, geo as any);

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
    canAccessUsersRead: true,
  };

  const nonAdmin: AssistantIdentity = {
    ...admin,
    canAccessPlatformStats: false,
    canAccessUsersRead: false,
  };

  const cmScope = { all: false as const, countries: ['CM'], states: [] };
  const cmUsersWhere = {
    _or: [
      { country: { _in: ['CM'] } },
      { client: { client_addresses: { address: { country: { _ilike: 'CM' } } } } },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    geo.scopeForUser.mockResolvedValue({ all: true });
    geo.usersWhere.mockResolvedValue(null);
  });

  it('registers admin tools only when canAccessPlatformStats is true', () => {
    const names = service.tools(admin).map((t) => t.toolSpec?.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'get_admin_growth_summary',
        'get_admin_platform_metrics',
        'get_admin_top_agents',
        'get_admin_markets',
        'list_admin_users',
      ])
    );
    expect(service.tools(nonAdmin)).toEqual([]);
  });

  it('registers list_admin_users when only canAccessUsersRead is true', () => {
    const names = service
      .tools({ ...nonAdmin, canAccessUsersRead: true })
      .map((t) => t.toolSpec?.name);
    expect(names).toEqual(['list_admin_users']);
  });

  it('lists recent users with cards and pagination meta', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      users: [
        {
          id: 'u1',
          first_name: 'Aisha',
          last_name: 'Okonkwo',
          email: 'aisha@example.com',
          phone_number: '+237600000001',
          created_at: '2026-12-01T00:00:00.000Z',
          user_type_id: 'client',
          client: { id: 'c1' },
          agent: null,
          business: null,
        },
      ],
      users_aggregate: { aggregate: { count: 23 } },
    });
    const result = await service.run('list_admin_users', {}, admin);
    expect(result.listMeta).toEqual({
      total: 23,
      page: 1,
      limit: 5,
      hasMore: true,
    });
    expect(result.cards?.[0]?.kind).toBe('user');
    expect(geo.scopeForUser).toHaveBeenCalledWith('admin-1', [
      'platform.users.read',
    ]);
    expect(hasura.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('ListAdminUsers'),
      expect.objectContaining({ where: {}, limit: 5, offset: 0 })
    );
  });

  it('does not union manage.* grants into the user-directory geo scope', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      users: [],
      users_aggregate: { aggregate: { count: 0 } },
    });
    await service.run('list_admin_users', {}, admin);
    expect(geo.scopeForUser.mock.calls[0][1]).toEqual(['platform.users.read']);
  });

  it('applies country geo filters for scoped admins', async () => {
    geo.scopeForUser.mockResolvedValueOnce(cmScope);
    geo.usersWhere.mockResolvedValueOnce(cmUsersWhere);
    hasura.executeQuery.mockResolvedValueOnce({
      users: [],
      users_aggregate: { aggregate: { count: 0 } },
    });
    await service.run(
      'list_admin_users',
      { query: 'aisha', page: 1, limit: 5 },
      admin
    );
    expect(geo.usersWhere).toHaveBeenCalledWith(cmScope);
    expect(hasura.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('ListAdminUsers'),
      expect.objectContaining({
        where: {
          _and: [
            expect.objectContaining({ _or: expect.any(Array) }),
            cmUsersWhere,
          ],
        },
      })
    );
  });

  it('refuses list_admin_users when geo scope is missing', async () => {
    geo.scopeForUser.mockResolvedValueOnce(null);
    const result = await service.run('list_admin_users', {}, admin);
    expect(result.content).toMatch(/not available/i);
    expect(hasura.executeQuery).not.toHaveBeenCalled();
  });

  it('refuses list_admin_users without users.read', async () => {
    const result = await service.run('list_admin_users', {}, nonAdmin);
    expect(result.content).toMatch(/not available/i);
    expect(hasura.executeQuery).not.toHaveBeenCalled();
    expect(geo.scopeForUser).not.toHaveBeenCalled();
  });

  it('keeps the geo filter when a scoped admin lists users with no search', async () => {
    geo.scopeForUser.mockResolvedValueOnce(cmScope);
    geo.usersWhere.mockResolvedValueOnce(cmUsersWhere);
    hasura.executeQuery.mockResolvedValueOnce({
      users: [],
      users_aggregate: { aggregate: { count: 0 } },
    });
    await service.run('list_admin_users', {}, admin);
    expect(hasura.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('ListAdminUsers'),
      expect.objectContaining({ where: cmUsersWhere, limit: 5, offset: 0 })
    );
  });

  it('pages with the clamped limit and escapes a wildcard merchant search', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      users: [],
      users_aggregate: { aggregate: { count: 0 } },
    });
    await service.run(
      'list_admin_users',
      { query: '100%_off', account_type: 'merchant', page: '2', limit: 99 },
      admin
    );
    expect(hasura.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('ListAdminUsers'),
      expect.objectContaining({
        limit: 6,
        offset: 6,
        where: {
          _and: [
            {
              _or: [
                { email: { _ilike: '%100\\%\\_off%' } },
                { first_name: { _ilike: '%100\\%\\_off%' } },
                { last_name: { _ilike: '%100\\%\\_off%' } },
                { phone_number: { _ilike: '%100\\%\\_off%' } },
              ],
            },
            { business: {} },
          ],
        },
      })
    );
  });

  it('does not query users when the admin id is missing', async () => {
    const result = await service.run('list_admin_users', { query: '%' }, {
      ...admin,
      userId: null,
    });
    expect(result.content).toMatch(/not available/i);
    expect(hasura.executeQuery).not.toHaveBeenCalled();
    expect(geo.scopeForUser).not.toHaveBeenCalled();
  });

  it('treats a missing user list and count as an empty page', async () => {
    hasura.executeQuery.mockResolvedValueOnce({
      users: null,
      users_aggregate: { aggregate: null },
    });
    const result = await service.run('list_admin_users', {}, admin);
    expect(result.listMeta).toEqual({
      total: 0,
      page: 1,
      limit: 5,
      hasMore: false,
    });
    expect(result.cards).toEqual([]);
    expect(JSON.parse(result.content).users).toEqual([]);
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
