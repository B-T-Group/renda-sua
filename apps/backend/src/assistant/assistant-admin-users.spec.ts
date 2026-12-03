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
});
