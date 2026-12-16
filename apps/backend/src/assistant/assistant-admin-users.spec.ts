import {
  buildAdminUsersWhere,
  formatAdminUserListResult,
  parseAdminUserListInput,
  resolveAccountType,
  type AdminUserRow,
} from './assistant-admin-users';

describe('assistant-admin-users', () => {
  it('defaults page size when limit omitted', () => {
    expect(parseAdminUserListInput({})).toEqual({
      query: '',
      page: 1,
      limit: 5,
      accountType: undefined,
    });
  });

  it('clamps limit and page', () => {
    expect(parseAdminUserListInput({ limit: 99, page: 0 })).toMatchObject({
      page: 1,
      limit: 6,
    });
  });

  it('builds search where across identity fields', () => {
    const where = buildAdminUsersWhere({
      query: 'aisha',
      page: 1,
      limit: 5,
    });
    expect(where).toEqual({
      _or: [
        { email: { _ilike: '%aisha%' } },
        { first_name: { _ilike: '%aisha%' } },
        { last_name: { _ilike: '%aisha%' } },
        { phone_number: { _ilike: '%aisha%' } },
      ],
    });
  });

  it('matches multi-word queries as first + last name', () => {
    const where = buildAdminUsersWhere({
      query: 'Aisha Okonkwo',
      page: 1,
      limit: 5,
    });
    expect(where).toMatchObject({
      _or: expect.arrayContaining([
        {
          _and: [
            { first_name: { _ilike: '%Aisha%' } },
            { last_name: { _ilike: '%Okonkwo%' } },
          ],
        },
      ]),
    });
  });

  it('resolves account type preferring profile rows', () => {
    const row: AdminUserRow = {
      id: 'u1',
      first_name: 'A',
      last_name: 'B',
      email: 'a@b.c',
      phone_number: null,
      created_at: '2026-01-01',
      user_type_id: 'client',
      client: { id: 'c1' },
      agent: { id: 'a1' },
      business: null,
    };
    expect(resolveAccountType(row)).toBe('client');
  });

  it('formats cards, listMeta, and hasMore', () => {
    const row: AdminUserRow = {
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
    };
    const result = formatAdminUserListResult({
      rows: [row],
      total: 23,
      page: 1,
      limit: 5,
      query: '',
    });
    expect(result.listMeta).toEqual({
      total: 23,
      page: 1,
      limit: 5,
      hasMore: true,
    });
    expect(result.cards?.[0]).toMatchObject({
      kind: 'user',
      id: 'u1',
      title: 'Aisha Okonkwo',
      href: '/admin/clients/u1/documents',
      user: {
        email: 'aisha@example.com',
        phone: '+237600000001',
        accountType: 'client',
      },
    });
    const payload = JSON.parse(result.content);
    expect(payload.hasMore).toBe(true);
    expect(payload.hint).toMatch(/Showing 1 of 23/);
  });

  it('escapes ilike wildcards so a search cannot match every user', () => {
    const where = buildAdminUsersWhere({
      query: '100%_off',
      page: 1,
      limit: 5,
    });
    const pattern = '%100\\%\\_off%';
    expect(where).toEqual({
      _or: [
        { email: { _ilike: pattern } },
        { first_name: { _ilike: pattern } },
        { last_name: { _ilike: pattern } },
        { phone_number: { _ilike: pattern } },
      ],
    });
  });

  it('escapes wildcards in the last-name half of a multi-word search', () => {
    const where = buildAdminUsersWhere({
      query: 'Ann 100%_off',
      page: 1,
      limit: 5,
    });
    expect(where).toMatchObject({
      _or: expect.arrayContaining([
        {
          _and: [
            { first_name: { _ilike: '%Ann%' } },
            { last_name: { _ilike: '%100\\%\\_off%' } },
          ],
        },
      ]),
    });
  });

  it('treats a blank search as every account and ignores unknown types', () => {
    expect(
      buildAdminUsersWhere(
        parseAdminUserListInput({ query: '   ', account_type: 'admin' })
      )
    ).toEqual({});
    expect(
      buildAdminUsersWhere(
        parseAdminUserListInput({ account_type: 'client' })
      )
    ).toEqual({ client: {} });
  });

  it('maps merchant aliases and keeps the type filter beside the search', () => {
    const parsed = parseAdminUserListInput({
      search: '  ada  ',
      user_type: ' Merchant ',
      page: '2.9',
      limit: null,
    });
    expect(parsed).toEqual({
      query: 'ada',
      page: 2,
      limit: 1,
      accountType: 'business',
    });
    expect(buildAdminUsersWhere(parsed)).toEqual({
      _and: [
        {
          _or: [
            { email: { _ilike: '%ada%' } },
            { first_name: { _ilike: '%ada%' } },
            { last_name: { _ilike: '%ada%' } },
            { phone_number: { _ilike: '%ada%' } },
          ],
        },
        { business: {} },
      ],
    });
    expect(parseAdminUserListInput({ user_type: 'seller' }).accountType).toBe(
      'business'
    );
    expect(parseAdminUserListInput({ user_type: 'store' }).accountType).toBe(
      'business'
    );
    expect(
      parseAdminUserListInput({ page: Infinity, limit: Number.NaN })
    ).toMatchObject({ page: 1, limit: 5 });
  });

  it('falls back when the preferred profile row is missing', () => {
    const businessOnly: AdminUserRow = {
      id: 'u-biz',
      first_name: null,
      last_name: '  ',
      email: null,
      phone_number: '+237600000009',
      created_at: '2026-12-01',
      user_type_id: 'client',
      client: null,
      agent: null,
      business: { id: 'b1', is_verified: true },
    };
    expect(resolveAccountType(businessOnly)).toBe('business');
    expect(resolveAccountType({
      ...businessOnly,
      user_type_id: 'agent',
      client: { id: 'c1' },
      business: null,
    })).toBe('client');
    expect(resolveAccountType({
      ...businessOnly,
      user_type_id: 'admin',
      business: null,
    })).toBe('client');
  });

  it('labels verification, name fallback, and the last page', () => {
    const agent: AdminUserRow = {
      id: 'u-agent',
      first_name: null,
      last_name: null,
      email: 'agent@example.com',
      phone_number: null,
      created_at: '2026-12-01',
      user_type_id: 'agent',
      client: null,
      agent: { id: 'a1', is_verified: true },
      business: null,
    };
    const verified = formatAdminUserListResult({
      rows: [agent],
      total: 6,
      page: 2,
      limit: 5,
      query: '',
    });
    expect(verified.cards?.[0]).toMatchObject({
      title: 'agent@example.com',
      href: '/admin/agents/u-agent/documents',
      user: { accountType: 'agent', verified: true },
    });
    const payload = JSON.parse(verified.content);
    expect(payload.hasMore).toBe(false);
    expect(payload.nextPage).toBeNull();
    expect(payload.hint).toBe('Showing 1 of 6 (page 2).');

    const unverified: AdminUserRow = {
      ...agent,
      id: 'u-store',
      email: null,
      phone_number: null,
      user_type_id: 'business',
      agent: null,
      business: { id: 'b1', is_verified: false },
    };
    const hidden = formatAdminUserListResult({
      rows: [unverified],
      total: 11,
      page: 2,
      limit: 5,
      query: 'shop',
    });
    expect(hidden.cards?.[0]).toMatchObject({
      title: 'u-store',
      href: '/admin/businesses/u-store/documents',
      user: { accountType: 'business', verified: false },
    });
    expect(JSON.parse(hidden.content).users[0].href).toBe(
      '/admin/businesses/u-store/documents'
    );
    expect(JSON.parse(hidden.content).hint).toMatch(/page 3/);
    expect(JSON.parse(hidden.content).nextPage).toBe(3);
  });
});
