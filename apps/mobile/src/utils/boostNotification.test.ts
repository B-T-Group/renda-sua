import { describe, expect, it } from 'vitest';
import {
  boostIdFromDeepLinkSegments,
  boostIdFromNotificationPayload,
} from './boostNotification';
import {
  extractAppPath,
  resolveDeepLinkTarget,
  targetPersonaForDeepLinkPath,
} from './appDeepLink';

const BOOST = 'b0000000-0000-4000-8000-000000000001';

describe('boostIdFromNotificationPayload', () => {
  it('reads the boost id from approved and gifted pushes', () => {
    expect(boostIdFromNotificationPayload({ type: 'boost_approved', boostId: BOOST })).toBe(BOOST);
    expect(boostIdFromNotificationPayload({ type: 'boost_gifted', boostId: BOOST })).toBe(BOOST);
    expect(boostIdFromNotificationPayload({ event: 'boost.approved', boostId: BOOST })).toBe(BOOST);
    expect(boostIdFromNotificationPayload({ event: 'boost.gifted', boostId: BOOST })).toBe(BOOST);
    expect(boostIdFromNotificationPayload({ screen: 'BusinessBoostDetail', boostId: BOOST })).toBe(BOOST);
  });

  it('ignores other pushes and invalid ids', () => {
    expect(boostIdFromNotificationPayload({ type: 'order_offer', boostId: BOOST })).toBeNull();
    expect(boostIdFromNotificationPayload({ type: 'boost_gifted', boostId: 'new' })).toBeNull();
    expect(boostIdFromNotificationPayload({ type: 'boost_gifted' })).toBeNull();
    expect(boostIdFromNotificationPayload({ type: 'boost_gifted', boostId: '../../admin' })).toBeNull();
    expect(boostIdFromNotificationPayload(undefined)).toBeNull();
  });
});

describe('boost deep links', () => {
  it('parses rendasua://, /app/ and web /business/boosts/<id> links', () => {
    for (const url of [
      'rendasua://business/boosts/' + BOOST,
      'https://rendasua.com/app/business/boosts/' + BOOST,
      'https://rendasua.com/business/boosts/' + BOOST,
    ]) {
      const path = extractAppPath(url);
      expect(path).toBe('business/boosts/' + BOOST);
      expect(resolveDeepLinkTarget(path as string)).toEqual({ type: 'businessBoost', id: BOOST });
      expect(targetPersonaForDeepLinkPath(path as string)).toBe('business');
    }
  });

  it('does not treat the create screen or other business links as a boost', () => {
    expect(boostIdFromDeepLinkSegments(['business', 'boosts', 'new'])).toBeNull();
    expect(resolveDeepLinkTarget('business/boosts/new')).toEqual({ type: 'dashboard' });
    expect(extractAppPath('https://rendasua.com/business/boosts/new')).toBeNull();
    expect(resolveDeepLinkTarget('business/locations/abc/dedicated-agents')).toEqual({
      type: 'dedicatedAgents',
      locationId: 'abc',
    });
  });
});
