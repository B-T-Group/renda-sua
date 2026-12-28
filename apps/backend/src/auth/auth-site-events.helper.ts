import { HttpException } from '@nestjs/common';
import { createHash } from 'crypto';
import { SiteEventsService } from '../site-events/site-events.service';
import type { TrackViewerIdentity } from '../tracking/resolve-track-viewer';
import type { ClientPlatform } from './platform.decorator';
import { markServerOriginatedViewer } from '../site-events/server-site-event-origin';

export function serverAuthViewer(userId?: string): TrackViewerIdentity {
  return {
    viewerType: userId ? 'user' : 'server',
    viewerId: userId || 'auth',
    jwtVerified: false,
  };
}

/**
 * Opaque analytics id for a signup attempt. The attempt id itself is a flow
 * credential, so only a one-way hash is sent to PostHog.
 */
export function signupAnalyticsId(
  attemptId?: string | null
): string | undefined {
  if (!attemptId) return undefined;
  const h = createHash('sha256')
    .update('rendasua-signup-analytics:' + attemptId)
    .digest('hex');
  // UUID shape is always accepted by the analytics privacy filter.
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    '5' + h.slice(13, 16),
    '8' + h.slice(17, 20),
    h.slice(20, 32),
  ].join('-');
}

export function authSendFailReason(error: unknown): string {
  if (error instanceof HttpException && error.getStatus() === 429) {
    return 'rate_limited';
  }
  const status =
    (error as { status?: number; response?: { status?: number } })?.status ??
    (error as { response?: { status?: number } })?.response?.status;
  if (status === 429) return 'rate_limited';
  return 'send_failed';
}

export function emitAuthSiteEvent(
  siteEvents: SiteEventsService | undefined,
  eventType: string,
  platform: ClientPlatform,
  metadata: Record<string, unknown>,
  viewer: TrackViewerIdentity,
  signupAttemptId?: string | null
): void {
  if (!siteEvents) return;
  const anonymousId = signupAnalyticsId(signupAttemptId);
  void siteEvents.trackEvent(
    {
      eventType: eventType as never,
      metadata: { source: 'server', platform, ...metadata },
    },
    markServerOriginatedViewer(
      viewer,
      anonymousId ? { anonymousId } : undefined
    )
  );
}
