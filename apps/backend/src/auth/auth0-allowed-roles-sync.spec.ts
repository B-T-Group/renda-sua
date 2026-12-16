const mockUsersGet = jest.fn();
const mockUsersUpdate = jest.fn();

jest.mock('auth0', () => ({
  ManagementClient: jest.fn().mockImplementation(() => ({
    users: {
      get: (...args: unknown[]) => mockUsersGet(...args),
      update: (...args: unknown[]) => mockUsersUpdate(...args),
    },
    jobs: { verifyEmail: jest.fn() },
  })),
}));

import { Auth0Service } from './auth0.service';

function build() {
  const config = {
    get: jest.fn().mockReturnValue({
      domain: 'example.auth0.com',
      managementClientId: 'id',
      managementClientSecret: 'secret',
      audience: 'https://example.auth0.com/api/v2/',
    }),
  };
  return new Auth0Service(config as any);
}

describe('Auth0Service.ensureAllowedRolesForPersonas', () => {
  beforeEach(() => {
    mockUsersGet.mockReset();
    mockUsersUpdate.mockReset().mockResolvedValue({});
  });

  it('adds a business role the account was never given (client signup, business added later)', async () => {
    mockUsersGet.mockResolvedValue({
      data: {
        app_metadata: {
          rendasua_user_id: 'u1',
          rendasua_allowed_roles: ['user', 'client'],
        },
      },
    });
    const added = await build().ensureAllowedRolesForPersonas({
      auth0Sub: 'auth0|1',
      personas: ['client', 'business'],
    });
    expect(added).toEqual(['business']);
    expect(mockUsersUpdate).toHaveBeenCalledWith(
      { id: 'auth0|1' },
      { app_metadata: { rendasua_allowed_roles: ['user', 'client', 'business'] } }
    );
  });

  it('only touches rendasua_allowed_roles (user id and default role are not written)', async () => {
    mockUsersGet.mockResolvedValue({
      data: { app_metadata: { rendasua_allowed_roles: ['user'] } },
    });
    await build().ensureAllowedRolesForPersonas({ auth0Sub: 'a', personas: ['agent'] });
    const body = mockUsersUpdate.mock.calls[0][1];
    expect(Object.keys(body.app_metadata)).toEqual(['rendasua_allowed_roles']);
  });

  it('is additive: keeps roles it does not know about and never removes any', async () => {
    mockUsersGet.mockResolvedValue({
      data: { app_metadata: { rendasua_allowed_roles: ['user', 'agent', 'ops'] } },
    });
    const added = await build().ensureAllowedRolesForPersonas({
      auth0Sub: 'a',
      personas: ['client'],
    });
    expect(added).toEqual(['client']);
    expect(mockUsersUpdate.mock.calls[0][1].app_metadata.rendasua_allowed_roles).toEqual([
      'user',
      'agent',
      'ops',
      'client',
    ]);
  });

  it('cannot be talked into granting anything but user/client/agent/business', async () => {
    mockUsersGet.mockResolvedValue({ data: { app_metadata: { rendasua_allowed_roles: ['user'] } } });
    const added = await build().ensureAllowedRolesForPersonas({
      auth0Sub: 'a',
      personas: ['admin', 'superuser', 'x-hasura-admin', 'user'],
    });
    expect(added).toEqual([]);
    expect(mockUsersUpdate).not.toHaveBeenCalled();
  });

  it('writes nothing when the roles are already there', async () => {
    mockUsersGet.mockResolvedValue({
      data: { app_metadata: { rendasua_allowed_roles: ['user', 'client', 'business'] } },
    });
    await expect(
      build().ensureAllowedRolesForPersonas({ auth0Sub: 'a', personas: ['client', 'business'] })
    ).resolves.toEqual([]);
    expect(mockUsersUpdate).not.toHaveBeenCalled();
  });

  it('starts from user when the account has no allowed roles on file', async () => {
    mockUsersGet.mockResolvedValue({ data: { app_metadata: {} } });
    await build().ensureAllowedRolesForPersonas({ auth0Sub: 'a', personas: ['business'] });
    expect(mockUsersUpdate.mock.calls[0][1].app_metadata.rendasua_allowed_roles).toEqual([
      'user',
      'business',
    ]);
  });

  it('does nothing without a sub', async () => {
    await expect(
      build().ensureAllowedRolesForPersonas({ auth0Sub: ' ', personas: ['business'] })
    ).resolves.toEqual([]);
    expect(mockUsersGet).not.toHaveBeenCalled();
  });

  it('throttles repeat attempts per account unless forced', async () => {
    mockUsersGet.mockResolvedValue({ data: { app_metadata: { rendasua_allowed_roles: ['user'] } } });
    const svc = build();
    await svc.ensureAllowedRolesForPersonas({ auth0Sub: 'a', personas: ['client'] });
    await svc.ensureAllowedRolesForPersonas({ auth0Sub: 'a', personas: ['client'] });
    expect(mockUsersGet).toHaveBeenCalledTimes(1);
    await svc.ensureAllowedRolesForPersonas({ auth0Sub: 'a', personas: ['client'], force: true });
    expect(mockUsersGet).toHaveBeenCalledTimes(2);
    await svc.ensureAllowedRolesForPersonas({ auth0Sub: 'b', personas: ['client'] });
    expect(mockUsersGet).toHaveBeenCalledTimes(3);
  });
});
