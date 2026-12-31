import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { PermissionsGuard } from './permissions.guard';
import { PERMISSIONS_KEY } from './permissions.decorator';
import { RbacService } from './rbac.service';

describe('PermissionsGuard', () => {
  let user: { id: string } | null;
  let guard: PermissionsGuard;
  const context = {
    getHandler: () => () => undefined,
    getClass: () => class TestController {},
    switchToHttp: () => ({ getRequest: () => ({}) }),
  } as unknown as ExecutionContext;

  beforeEach(() => {
    user = { id: 'user-1' };
    guard = new PermissionsGuard(
      {
        getAllAndOverride: (key: string) =>
          key === PERMISSIONS_KEY ? ['platform.moderate.items'] : [],
      } as unknown as Reflector,
      { getUser: async () => user } as unknown as HasuraUserService,
      {
        getEffectiveAccess: async () => ({
          isSuperuser: false,
          roles: [],
          permissions: [],
        }),
      } as unknown as RbacService
    );
  });

  it('returns 403 when a signed-in user lacks the permission', async () => {
    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 403,
      message: 'Access denied. Required privileges missing.',
    });
  });

  it('returns 401 when there is no signed-in user', async () => {
    user = null;
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException
    );
  });
});
