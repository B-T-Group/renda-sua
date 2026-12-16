import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

export const AI_REEL_PROVIDER_QUOTA_MARKER = 'AI_REEL_PROVIDER_QUOTA';

/**
 * Alert on-call when the video provider fails with billing or prepaid-quota
 * exhaustion. Fingerprinted by marker so many failed reels increment one
 * Sentry issue instead of opening one per reel. Slack for this path is the
 * order-status Lambda webhook, which is order-specific, so Sentry + a
 * greppable error log is the Nest admin alert used here.
 */
export function reportReelAiProviderQuota(params: {
  logger: Logger;
  reelId?: string;
  businessId?: string;
  message: string;
  category: string;
}): void {
  const detail = params.message.slice(0, 500);
  params.logger.error(
    `${AI_REEL_PROVIDER_QUOTA_MARKER} reel=${
      params.reelId ?? 'unknown'
    } business=${params.businessId ?? 'unknown'} category=${
      params.category
    } ${detail}`
  );
  try {
    Sentry.withScope((scope) => {
      scope.setTag('ai_reel_anomaly', AI_REEL_PROVIDER_QUOTA_MARKER);
      scope.setLevel('error');
      scope.setExtras({
        reelId: params.reelId ?? null,
        businessId: params.businessId ?? null,
        category: params.category,
        detail,
      });
      scope.setFingerprint(['ai_reel_anomaly', AI_REEL_PROVIDER_QUOTA_MARKER]);
      Sentry.captureMessage(AI_REEL_PROVIDER_QUOTA_MARKER, 'error');
    });
  } catch {
    // Alerting must never break generation failure handling.
  }
}
