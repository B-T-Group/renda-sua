import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { SiteEventsService } from './site-events.service';
import { normalizeSiteEventMetadata } from './site-event-metadata.util';
import { SITE_EVENT_TYPES_V1, SERVER_SITE_EVENT_TYPES } from './site-event-types';
import { TrackSiteEventDto } from './dto/track-site-event.dto';
import { SiteEventsController } from './site-events.controller';

const anon = { viewerType: 'anon', viewerId: 'anon-1', jwtVerified: false };
const FBCLID = 'IwAR2F4-dbP0l7Mn1IawQQGCINEz7PYXQvwjNwB_qa2ofrHyiLjcbCRxTDMgk1234567';

describe('/for-business site events', () => {
  let service: SiteEventsService;
  let hasura: { executeQuery: jest.Mock; executeMutation: jest.Mock };

  beforeEach(() => {
    hasura = {
      executeQuery: jest.fn().mockResolvedValue({ site_events: [] }),
      executeMutation: jest.fn().mockResolvedValue({ insert_site_events_one: { id: 'evt-1' } }),
    };
    service = new SiteEventsService(hasura as never);
  });

  it('are public client event types (not server-only)', () => {
    expect(SITE_EVENT_TYPES_V1).toContain('for_business.page_viewed');
    expect(SITE_EVENT_TYPES_V1).toContain('for_business.cta_clicked');
    expect(SERVER_SITE_EVENT_TYPES as readonly string[]).not.toContain('for_business.page_viewed');
  });

  it('the DTO accepts both types through the public validation pipe', async () => {
    const pipe = new ValidationPipe({ transform: true, whitelist: true });
    for (const eventType of ['for_business.page_viewed', 'for_business.cta_clicked']) {
      const out = await pipe.transform(
        { eventType, metadata: { utm_source: 'facebook' } },
        { type: 'body', metatype: TrackSiteEventDto }
      );
      expect(out.eventType).toBe(eventType);
    }
  });

  it('the public controller records an anonymous ad visitor page view', async () => {
    const controller = new SiteEventsController(service);
    const res = await controller.trackSiteEvent(
      { eventType: 'for_business.page_viewed', metadata: { utm_source: 'facebook', fbclid: FBCLID } } as TrackSiteEventDto,
      { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'x-anonymous-id': 'anon-1' }, ip: '1.2.3.4' }
    );
    expect(res).toEqual({ success: true });
    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('InsertSiteEvent'),
      {
        object: {
          event_type: 'for_business.page_viewed',
          subject_type: null,
          subject_id: null,
          metadata: { utm_source: 'facebook', fbclid: FBCLID },
          viewer_type: 'anon',
          viewer_id: 'anon-1',
        },
      }
    );
    // Subjectless events skip the dedupe lookup.
    expect(hasura.executeQuery).not.toHaveBeenCalled();
  });

  it('records a CTA click with cta_location and target_intent', async () => {
    await service.trackEvent(
      {
        eventType: 'for_business.cta_clicked',
        metadata: {
          cta_location: 'Pricing',
          target_intent: 'business_sell',
          utm_campaign: 'merchants_dec',
          locale: 'fr-CA',
          market: 'ca',
        },
      },
      anon
    );
    expect(hasura.executeMutation.mock.calls[0][1].object.metadata).toEqual({
      cta_location: 'pricing',
      target_intent: 'business_sell',
      utm_campaign: 'merchants_dec',
      locale: 'fr',
      market: 'CA',
    });
  });

  it('rejects a non-inventory subject on /for-business events', async () => {
    await expect(
      service.trackEvent(
        { eventType: 'for_business.page_viewed', subjectType: 'page', subjectId: '33333333-3333-4333-8333-333333333333' },
        anon
      )
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  describe('metadata validation', () => {
    it('keeps all attribution keys and strips the referrer query string', () => {
      expect(
        normalizeSiteEventMetadata(
          'for_business.page_viewed',
          {
            utm_source: ' facebook ',
            utm_medium: 'paid_social',
            utm_campaign: 'merchants 2026',
            utm_content: 'video_a',
            utm_term: 'sell online',
            fbclid: FBCLID,
            referrer: 'https://l.facebook.com/l.php?u=https%3A%2F%2Frendasua.com&h=abc',
            locale: 'EN',
            market: 'cm',
          },
          'anon'
        )
      ).toEqual({
        utm_source: 'facebook',
        utm_medium: 'paid_social',
        utm_campaign: 'merchants 2026',
        utm_content: 'video_a',
        utm_term: 'sell online',
        fbclid: FBCLID,
        referrer: 'https://l.facebook.com/l.php',
        locale: 'en',
        market: 'CM',
      });
    });

    it('drops unknown keys, PII, non-strings and CTA-only keys on page views', () => {
      expect(
        normalizeSiteEventMetadata(
          'for_business.page_viewed',
          {
            email: 'x@y.z',
            phone: '+237699001122',
            utm_campaign: 'owner@example.com',
            utm_term: '+237 699 00 11 22',
            utm_source: 42,
            utm_medium: '   ',
            cta_location: 'hero',
            target_intent: 'business_sell',
            extra: 'drop',
            locale: 'english',
            market: 'Cameroon',
            referrer: 'javascript:alert(1)',
          },
          'anon'
        )
      ).toEqual({});
    });

    it('truncates over-long values instead of rejecting the event', () => {
      const out = normalizeSiteEventMetadata(
        'for_business.cta_clicked',
        { fbclid: 'a'.repeat(1000), utm_source: 'b'.repeat(300), cta_location: 'c'.repeat(80) },
        'anon'
      );
      expect((out.fbclid as string).length).toBe(255);
      expect((out.utm_source as string).length).toBe(100);
      expect(out.cta_location).toBeUndefined();
    });

    it('drops CTA tokens with unexpected characters', () => {
      expect(
        normalizeSiteEventMetadata(
          'for_business.cta_clicked',
          { cta_location: '<script>', target_intent: 'business sell!' },
          'anon'
        )
      ).toEqual({});
    });

    it('normalizes an underscore locale and strips control characters from UTM values', () => {
      expect(
        normalizeSiteEventMetadata(
          'for_business.page_viewed',
          { locale: 'FR_ca', utm_source: 'face\u0000book', market: ' ca ' },
          'anon'
        )
      ).toEqual({ locale: 'fr', utm_source: 'face book', market: 'CA' });
    });

    it('does not change metadata handling for other events', () => {
      expect(
        normalizeSiteEventMetadata('ftue.onboarding.started', { utm_source: 'facebook', step: 1 }, 'anon')
      ).toEqual({ utm_source: 'facebook', step: 1 });
    });
  });
});
