import { ClsService } from 'nestjs-cls';
import { isPresenceSkippedPath } from '../merchant-presence/merchant-activity';
import { REQUEST_CONTEXT_CLS_KEY } from './request-context';
import { buildRequestContextFromHeaders } from './request-context.util';

/** Populate nestjs-cls with RequestContext for the current HTTP request. */
export function setupRequestContextCls(
  cls: ClsService,
  req: { headers?: Record<string, unknown>; originalUrl?: string; url?: string }
): void {
  const ctx = buildRequestContextFromHeaders(req?.headers);
  if (isPresenceSkippedPath(req?.originalUrl || req?.url)) {
    ctx.skipPresence = true;
  }
  cls.set(REQUEST_CONTEXT_CLS_KEY, ctx);
}
