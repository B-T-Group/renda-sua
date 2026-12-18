import {
  boostAdSetPromotedObject,
  boostFacebookOnly,
  facebookOnlyResumeTargeting,
  boostMetaName,
  boostStoreLink,
  buildBoostTargeting,
  cityGeoTargeting,
  wholeCityGeoTargeting,
  radiusGeoTargeting,
  reviewFeedbackReason,
  reviewOutcome,
} from './boost-meta.util';

describe('boost Meta helpers', () => {
  it('targets a radius around the store pin, clamped to Meta limits', () => {
    expect(radiusGeoTargeting({ latitude: 4.05, longitude: 9.7 }, 10)?.custom_locations).toEqual([
      { latitude: 4.05, longitude: 9.7, radius: 10, distance_unit: 'kilometer' },
    ]);
    expect(radiusGeoTargeting({ latitude: '4.05', longitude: '9.7' }, 500)?.custom_locations?.[0].radius).toBe(80);
    expect(radiusGeoTargeting({ latitude: 0, longitude: 0 }, 10)).toBeNull();
    expect(radiusGeoTargeting({ city: 'Douala' }, 10)).toBeNull();
    expect(radiusGeoTargeting({ latitude: 4, longitude: 9 }, 0)?.custom_locations?.[0].radius).toBe(10);
    expect(radiusGeoTargeting({ latitude: 4, longitude: 9 }, Number.NaN)?.custom_locations?.[0].radius).toBe(10);
    expect(radiusGeoTargeting({ latitude: 4, longitude: 9 }, 0.6)?.custom_locations?.[0].radius).toBe(1);
    expect(radiusGeoTargeting({ latitude: 91, longitude: 9 }, 10)).toBeNull();
    expect(radiusGeoTargeting({ latitude: 4, longitude: 181 }, 10)).toBeNull();
    expect(radiusGeoTargeting({ latitude: '-90', longitude: '180' }, 10)?.custom_locations?.[0]).toMatchObject({
      latitude: -90, longitude: 180, radius: 10,
    });
  });

  it('uses at least 17 km for city targeting', () => {
    expect(cityGeoTargeting('123', 5).cities?.[0].radius).toBe(17);
    expect(cityGeoTargeting('123', 0).cities?.[0].radius).toBe(17);
  });

  it('targets a whole city without radius or distance_unit', () => {
    expect(wholeCityGeoTargeting('2430536')).toEqual({
      cities: [{ key: '2430536' }],
      location_types: ['home', 'recent'],
    });
  });

  it('copies the template targeting for everyone in the area (no app_install_state, no country)', () => {
    const geo = radiusGeoTargeting({ latitude: 4.05, longitude: 9.7 }, 10)!;
    expect(buildBoostTargeting(geo)).toEqual({
      geo_locations: {
        custom_locations: [{ latitude: 4.05, longitude: 9.7, radius: 10, distance_unit: 'kilometer' }],
        location_types: ['home', 'recent'],
      },
      age_min: 18,
      age_max: 65,
      brand_safety_content_filter_levels: ['FACEBOOK_RELAXED', 'AN_RELAXED'],
      targeting_automation: { advantage_audience: 1 },
    });
    const t = buildBoostTargeting(geo) as unknown as Record<string, unknown>;
    expect(t).not.toHaveProperty('app_install_state');
    expect(t).not.toHaveProperty('subscriber_universe');
    expect((t.geo_locations as Record<string, unknown>).countries).toBeUndefined();
  });

  it('puts the product set on the ad set promoted object (catalog Sales campaigns require it)', () => {
    expect(boostAdSetPromotedObject('ps1', 'app1', ['https://play.google.com/store'])).toEqual({
      product_set_id: 'ps1',
      application_id: 'app1',
      custom_event_type: 'CONTENT_VIEW',
      object_store_urls: ['https://play.google.com/store'],
    });
  });

  it('links to the store page with UTM tags (restaurants on the menu)', () => {
    const link = boostStoreLink({ origin: 'https://rendasua.com/', locationId: 'loc1', boostId: 'b1', isRestaurant: true, content: 'cr1' });
    expect(link).toBe('https://rendasua.com/store/loc1?menu=food&utm_source=meta&utm_medium=paid&utm_campaign=boost_b1&utm_content=cr1');
    expect(boostStoreLink({ origin: 'https://rendasua.com', locationId: 'loc 1', boostId: 'b1' })).toBe(
      'https://rendasua.com/store/loc%201?utm_source=meta&utm_medium=paid&utm_campaign=boost_b1'
    );
  });

  it('names Meta objects with the business and its vendor id', () => {
    expect(boostMetaName('campaign', { boostId: 'b1', businessId: 'biz1', businessName: 'Chez  X' })).toBe(
      'Rendasua boost campaign | Chez X on Rendasua | boost:b1 | vendor_id:biz1'
    );
  });

  it('maps Meta review statuses', () => {
    expect(reviewOutcome(['DISAPPROVED', 'DISAPPROVED'])).toBe('rejected');
    expect(reviewOutcome(['DISAPPROVED', 'ACTIVE'])).toBe('active');
    expect(reviewOutcome(['PENDING_REVIEW'])).toBe('pending');
    expect(reviewOutcome(['PAUSED'])).toBe('unknown');
    expect(reviewOutcome([])).toBe('unknown');
    expect(reviewOutcome(['DISAPPROVED', 'PENDING_REVIEW'])).toBe('pending');
    expect(reviewOutcome(['DISAPPROVED', 'PAUSED'])).toBe('unknown');
    expect(reviewOutcome(['ACTIVE', 'PENDING_REVIEW'])).toBe('active');
    expect(reviewOutcome(['IN_PROCESS'])).toBe('pending');
    expect(reviewOutcome(['PREAPPROVED'])).toBe('pending');
    expect(reviewFeedbackReason({ global: { ALCOHOL: 'Ads may not promote alcohol' } })).toBe('Ads may not promote alcohol');
    expect(reviewFeedbackReason({ global: { A: '', B: 'one', C: 'two' } })).toBe('one two');
    expect(reviewFeedbackReason({ global: {} })).toBeNull();
    expect(reviewFeedbackReason(null)).toBeNull();
    expect(reviewFeedbackReason({ global: { P: 'a'.repeat(1200) } })).toHaveLength(1000);
  });

  it('falls back to Facebook-only placements when no Instagram account is configured, keeping the area and ages', () => {
    const geo = radiusGeoTargeting({ latitude: 4.05, longitude: 9.7 }, 10)!;
    expect(buildBoostTargeting(geo, { facebookOnly: true })).toEqual({
      ...buildBoostTargeting(geo),
      publisher_platforms: ['facebook'],
    });
    expect(buildBoostTargeting(geo, { facebookOnly: false })).not.toHaveProperty('publisher_platforms');
    expect(buildBoostTargeting(geo)).not.toHaveProperty('publisher_platforms');
  });

  it('treats an empty or blank Instagram account id as not configured', () => {
    expect(boostFacebookOnly(undefined)).toBe(true);
    expect(boostFacebookOnly(null)).toBe(true);
    expect(boostFacebookOnly('')).toBe(true);
    expect(boostFacebookOnly('  ')).toBe(true);
    expect(boostFacebookOnly('17841400000000000')).toBe(false);
  });

  it('adds Facebook-only placements to stored targeting on resume only when needed', () => {
    const stored = buildBoostTargeting(radiusGeoTargeting({ latitude: 4.05, longitude: 9.7 }, 10)!);
    expect(facebookOnlyResumeTargeting(stored, true)).toEqual({ ...stored, publisher_platforms: ['facebook'] });
    expect(facebookOnlyResumeTargeting({ ...stored, publisher_platforms: ['facebook'] }, true)).toBeNull();
    expect(facebookOnlyResumeTargeting(stored, false)).toBeNull();
    expect(facebookOnlyResumeTargeting(null, true)).toBeNull();
  });
});
