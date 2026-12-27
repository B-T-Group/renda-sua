/**
 * Site analytics client — posts to Nest `POST /track-site-event`.
 * Fire-and-forget; never throws to callers.
 */

import { Platform } from 'react-native';
import { publicApiPost } from '../publicApiClient';
import { api } from '../apiClient';
import { getOrCreateRsAnonymousId } from '../../utils/rsAnonymousId';
import Auth0DirectService from '../auth0DirectService';
import { capturePostHogEvent } from '../posthog';

export type SiteEventType = string;

export type TrackSiteEventInput = {
  eventType: SiteEventType;
  metadata?: Record<string, unknown>;
  subjectType?: string;
  subjectId?: string;
  /**
   * Signed-out only: replaces the per-install `rs_anon_id` header (assistant
   * events use the chat thread id so guest chats stay unlinkable; eng plan §3.3).
   * Never sent in the body.
   */
  anonymousId?: string;
};

async function postTrackSiteEvent(input: TrackSiteEventInput): Promise<void> {
  const { anonymousId, ...body } = input;
  const headers: Record<string, string> = {
    'x-rendasua-platform': Platform.OS,
  };
  const token = await Auth0DirectService.getAccessToken().catch(() => null);
  if (token) {
    await api.post('/track-site-event', body, { headers });
    return;
  }
  const anonId = anonymousId || (await getOrCreateRsAnonymousId());
  await publicApiPost('/track-site-event', body, {
    headers: { ...headers, 'X-Anonymous-Id': anonId },
  });
}

export function trackSiteEvent(input: TrackSiteEventInput): void {
  try {
    // Preserve the unlinkability of guest assistant events.
    if (!input.anonymousId) {
      capturePostHogEvent(input.eventType, {
        ...input.metadata,
        ...(input.subjectType ? { subject_type: input.subjectType } : {}),
        ...(input.subjectId ? { subject_id: input.subjectId } : {}),
      });
    }
  } catch {
    // analytics errors must never surface to the user
  }
  void postTrackSiteEvent(input).catch(() => {
    // analytics errors must never surface to the user
  });
}

export const AppEventsService = {
  track: trackSiteEvent,
};

export default AppEventsService;
