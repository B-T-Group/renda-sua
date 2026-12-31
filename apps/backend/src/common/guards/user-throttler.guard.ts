import {
  ExecutionContext,
  Inject,
  Injectable,
  Optional,
  SetMetadata,
  applyDecorators,
} from '@nestjs/common';
import { ModuleRef, Reflector } from '@nestjs/core';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type {
  ThrottlerModuleOptions,
  ThrottlerStorage,
} from '@nestjs/throttler';
import type {
  ThrottlerLimitDetail,
  ThrottlerRequest,
} from '@nestjs/throttler/dist/throttler.guard.interface';
import { AuthGuard } from '../../auth/auth.guard';
import { IS_PUBLIC_KEY } from '../../auth/public.decorator';

export const VERIFIED_USER_LIMIT_KEY = 'verifiedUserThrottleLimit';

/** Anonymous callers are limited per IP; verified users get twice that per user. */
export const AddressThrottle = (anonymousLimit: number) =>
  applyDecorators(
    Throttle({ short: { limit: anonymousLimit, ttl: 60000 } }),
    SetMetadata(VERIFIED_USER_LIMIT_KEY, anonymousLimit * 2)
  );

/**
 * Rate limits by authenticated user id on protected routes; public routes
 * and anonymous callers are tracked by IP. Address lookup routes also give
 * verified users their own, higher limit.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  @Optional()
  @Inject(ModuleRef)
  private readonly moduleRef?: ModuleRef;

  constructor(
    options: ThrottlerModuleOptions,
    storageService: ThrottlerStorage,
    reflector: Reflector
  ) {
    super(options, storageService, reflector);
  }

  protected override async handleRequest(
    requestProps: ThrottlerRequest
  ): Promise<boolean> {
    const { context } = requestProps;
    const userLimit = this.reflector.getAllAndOverride<number | undefined>(
      VERIFIED_USER_LIMIT_KEY,
      [context.getHandler()]
    );
    let limit = requestProps.limit;
    if (userLimit) {
      const { req } = this.getRequestResponse(context);
      // This guard runs before the global AuthGuard. Resolve optional identity
      // here using the same verification; invalid tokens remain anonymous.
      if (!req.user && req.headers?.authorization && this.moduleRef) {
        try {
          const auth = this.moduleRef.get(AuthGuard, { strict: false });
          await auth.canActivate(context);
        } catch {
          delete req.user;
        }
      }
      if (typeof req.user?.sub === 'string' && req.user.sub) {
        limit = userLimit;
      }
    }
    return super.handleRequest({
      ...requestProps,
      limit,
      getTracker: async (req) => this.resolveTracker(req, context),
    });
  }

  protected override async throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail
  ): Promise<void> {
    const { res } = this.getRequestResponse(context);
    // The named throttler emits Retry-After-short; also send the standard header.
    res.header(
      'Retry-After',
      Math.max(1, Math.ceil(detail.timeToBlockExpire || 1))
    );
    await super.throwThrottlingException(context, detail);
  }

  private async resolveTracker(
    req: Record<string, any>,
    context: ExecutionContext
  ): Promise<string> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const userLimit = this.reflector.getAllAndOverride<number | undefined>(
      VERIFIED_USER_LIMIT_KEY,
      [context.getHandler()]
    );
    if (userLimit && typeof req.user?.sub === 'string' && req.user.sub) {
      return 'user-' + req.user.sub;
    }
    if (isPublic) {
      return 'ip-' + req.ip;
    }
    const sub = req.user?.sub;
    if (sub) {
      return 'user-' + sub;
    }
    return 'ip-' + req.ip;
  }
}
