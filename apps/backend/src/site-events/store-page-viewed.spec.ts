import { BadRequestException } from '@nestjs/common';
import { SiteEventsService, STORE_PAGE_VIEW_DEDUPE_MS } from './site-events.service';
import { normalizeSiteEventMetadata } from './site-event-metadata.util';
import { SITE_EVENT_TYPES_V1 } from './site-event-types';

const LOC = '33333333-3333-4333-8333-333333333333';
const viewer = { viewerType: 'anon', viewerId: 'a1', jwtVerified: false };

describe('store.page_viewed site event', () => {
  let service: SiteEventsService;
  let hasura: { executeQuery: jest.Mock; executeMutation: jest.Mock };

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-19T18:00:00.000Z'));
    hasura = {
      executeQuery: jest.fn().mockResolvedValue({ site_events: [] }),
      executeMutation: jest.fn().mockResolvedValue({ insert_site_events_one: { id: 'evt-1' } }),
    };
    service = new SiteEventsService(hasura as any);
  });

  afterEach(() => jest.useRealTimers());

  it('is an allowed client event type', () => {
    expect(SITE_EVENT_TYPES_V1).toContain('store.page_viewed');
  });

  it('records a view with a business_location subject and sanitized platform', async () => {
    await service.trackEvent(
      {
        eventType: 'store.page_viewed',
        subjectType: 'business_location',
        subjectId: LOC,
        metadata: { platform: 'iOS', source: 'qr', email: 'x@y.z', extra: 'drop me' },
      },
      viewer
    );
    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('InsertSiteEvent'),
      {
        object: expect.objectContaining({
          event_type: 'store.page_viewed',
          subject_type: 'business_location',
          subject_id: LOC,
          metadata: { platform: 'ios', source: 'qr' },
        }),
      }
    );
  });

  it('requires subject business_location with a subject id', async () => {
    await expect(
      service.trackEvent({ eventType: 'store.page_viewed' }, viewer)
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.trackEvent(
        { eventType: 'store.page_viewed', subjectType: 'inventory_item', subjectId: LOC },
        viewer
      )
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('does not accept a business_location subject on other events', async () => {
    await expect(
      service.trackEvent(
        { eventType: 'ftue.browse.session_started', subjectType: 'business_location', subjectId: LOC },
        viewer
      )
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('dedupes the same viewer and store within 30 minutes', async () => {
    await service.trackEvent(
      { eventType: 'store.page_viewed', subjectType: 'business_location', subjectId: LOC },
      viewer
    );
    expect(STORE_PAGE_VIEW_DEDUPE_MS).toBe(30 * 60 * 1000);
    expect(hasura.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('RecentDuplicateLookup'),
      expect.objectContaining({
        eventType: 'store.page_viewed',
        subjectType: 'business_location',
        subjectId: LOC,
        since: '2026-12-19T17:30:00.000Z',
      })
    );
  });

  it('drops a duplicate view found inside the window', async () => {
    hasura.executeQuery.mockResolvedValue({ site_events: [{ id: 'prev' }] });
    await service.trackEvent(
      { eventType: 'store.page_viewed', subjectType: 'business_location', subjectId: LOC },
      viewer
    );
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('keeps the 12-hour dedupe window for other subject events', async () => {
    await service.trackEvent(
      { eventType: 'inventory.card.view_details_click', subjectType: 'inventory_item', subjectId: LOC },
      viewer
    );
    expect(hasura.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('RecentDuplicateLookup'),
      expect.objectContaining({ since: '2026-12-19T06:00:00.000Z' })
    );
  });

  it('sanitizes platform and source metadata', () => {
    expect(
      normalizeSiteEventMetadata(
        'store.page_viewed',
        { platform: ' Android ', source: 'share_link', phone: '699001122', other: 1 },
        'anon'
      )
    ).toEqual({ platform: 'android', source: 'share_link' });
    expect(
      normalizeSiteEventMetadata('store.page_viewed', { platform: 'windows', source: 'a b c' }, 'user')
    ).toEqual({});
    expect(normalizeSiteEventMetadata('store.page_viewed', { platform: 3 }, 'user')).toEqual({});
  });
});
