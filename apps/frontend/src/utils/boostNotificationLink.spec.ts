import { boostNotificationPath, boostNotificationPathOrCreate } from './boostNotificationLink';

const BOOST = 'b0000000-0000-4000-8000-000000000001';

describe('boostNotificationPath', () => {
  it('returns the boost detail path for approved and gifted notices', () => {
    expect(boostNotificationPath({ message_payload: { type: 'boost_approved', boostId: BOOST } })).toBe('/business/boosts/' + BOOST);
    expect(boostNotificationPath({ message_payload: { event: 'boost.gifted', boostId: BOOST } })).toBe('/business/boosts/' + BOOST);
  });

  it('falls back to an internal path when boostId is missing', () => {
    expect(boostNotificationPath({ message_payload: { type: 'boost_gifted', path: '/business/boosts/' + BOOST } })).toBe('/business/boosts/' + BOOST);
    expect(boostNotificationPath({ message_payload: { type: 'boost_gifted', url: '/business/boosts/' + BOOST + '/' } })).toBe('/business/boosts/' + BOOST);
  });

  it('normalizes an uppercase boost id and accepts the detail screen marker', () => {
    expect(boostNotificationPath({ message_payload: { type: 'boost_approved', boostId: BOOST.toUpperCase() } })).toBe('/business/boosts/' + BOOST);
    expect(boostNotificationPath({ message_payload: { screen: 'BusinessBoostDetail', boostId: BOOST } })).toBe('/business/boosts/' + BOOST);
  });

  it('never returns an external or unrelated target', () => {
    expect(boostNotificationPath({ message_payload: { type: 'boost_gifted', path: 'https://evil.example/business/boosts/' + BOOST } })).toBeNull();
    expect(boostNotificationPath({ message_payload: { type: 'boost_gifted', url: '//evil.example' } })).toBeNull();
    expect(boostNotificationPath({ message_payload: { type: 'boost_gifted', boostId: '../../admin' } })).toBeNull();
    expect(boostNotificationPath({ message_payload: { type: 'boost_gifted', path: '/business/boosts/' + BOOST + '?next=https://evil.example' } })).toBeNull();
  });

  it('ignores messages that are not boost notices', () => {
    expect(boostNotificationPath({ message_payload: { event: 'order_busy', boostId: BOOST } })).toBeNull();
    expect(boostNotificationPath({ message_payload: null })).toBeNull();
    expect(boostNotificationPath(null)).toBeNull();
  });
});

describe('boostNotificationPathOrCreate', () => {
  it('opens the boost creation page for a promote nudge', () => {
    expect(boostNotificationPathOrCreate({ message_payload: { type: 'boost_promote_nudge', path: '/business/boosts/new' } })).toBe('/business/boosts/new');
    expect(boostNotificationPathOrCreate({ message_payload: { event: 'boost.promote_nudge' } })).toBe('/business/boosts/new');
    expect(boostNotificationPathOrCreate({ message_payload: { screen: 'BusinessBoostCreate' } })).toBe('/business/boosts/new');
  });

  it('keeps boost detail notices and ignores other messages', () => {
    expect(boostNotificationPathOrCreate({ message_payload: { type: 'boost_approved', boostId: BOOST } })).toBe('/business/boosts/' + BOOST);
    expect(boostNotificationPathOrCreate({ message_payload: { type: 'order_offer' } })).toBeNull();
    expect(boostNotificationPathOrCreate(null)).toBeNull();
  });
});
