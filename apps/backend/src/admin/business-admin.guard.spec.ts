import {
  ExecutionContext,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import { PermissionService } from '../auth/permission.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { BusinessAdminGuard } from './business-admin.guard';

describe('BusinessAdminGuard authorization errors', () => {
  const context = {
    switchToHttp: () => ({ getRequest: () => ({}) }),
  } as unknown as ExecutionContext;
  const make = (error: Error) =>
    new BusinessAdminGuard(
      {
        getUser: async () => {
          throw error;
        },
      } as unknown as HasuraUserService,
      {} as PermissionService
    );

  it('preserves a forbidden persona error', async () => {
    const error = new HttpException(
      'JWT default role is not in allowed roles',
      403
    );
    await expect(make(error).canActivate(context)).rejects.toBe(error);
  });

  it('returns 403 for a disabled persona', async () => {
    const error = new HttpException(
      'Active persona does not match an enabled profile for this account',
      400
    );
    await expect(make(error).canActivate(context)).rejects.toMatchObject({
      status: 403,
    });
  });

  it('keeps unknown authentication failures as 401', async () => {
    await expect(
      make(new Error('unknown')).canActivate(context)
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
