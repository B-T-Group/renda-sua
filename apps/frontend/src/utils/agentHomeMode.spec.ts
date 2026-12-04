import {
  agentHomeMode,
  earnMoney,
  markTutorialSeen,
  needsEarnChoice,
  showsActiveOrdersNav,
  tutorialTracksFor,
  unseenTutorialTracks,
} from './agentHomeMode';

describe('agentHomeMode', () => {
  it('maps focus to a Home', () => {
    expect(agentHomeMode('delivery')).toBe('deliveries');
    expect(agentHomeMode('commercial')).toBe('prospecting');
    expect(agentHomeMode('both')).toBe('both');
    expect(agentHomeMode(null)).toBe('both');
  });

  it('asks for the choice only when focus_confirmed_at is explicitly null', () => {
    expect(needsEarnChoice({ focus_confirmed_at: null })).toBe(true);
    expect(
      needsEarnChoice({ focus_confirmed_at: '2026-12-04T10:00:00Z' })
    ).toBe(false);
    expect(needsEarnChoice({})).toBe(false);
    expect(needsEarnChoice(null)).toBe(false);
  });

  it('plays delivery then prospecting for both', () => {
    expect(tutorialTracksFor('both')).toEqual(['delivery', 'commercial']);
    expect(tutorialTracksFor('commercial')).toEqual(['commercial']);
  });

  it('hides Active Orders for prospecting unless an order is active', () => {
    expect(showsActiveOrdersNav('commercial', 0)).toBe(false);
    expect(showsActiveOrdersNav('commercial', 1)).toBe(true);
    expect(showsActiveOrdersNav('delivery', 0)).toBe(true);
  });

  it('puts FCFA after the amount', () => {
    expect(earnMoney(7500, 'XAF', 'fr')).toBe('7\u00A0500\u00A0FCFA');
    expect(earnMoney(7500, 'XAF', 'en')).toBe('7\u00A0500\u00A0FCFA');
  });

  it('stores tutorial seen state per user and track', () => {
    window.localStorage.clear();
    expect(unseenTutorialTracks('u1', ['delivery', 'commercial'])).toEqual([
      'delivery',
      'commercial',
    ]);
    markTutorialSeen('u1', ['delivery']);
    expect(unseenTutorialTracks('u1', ['delivery', 'commercial'])).toEqual([
      'commercial',
    ]);
    expect(unseenTutorialTracks('u2', ['delivery'])).toEqual(['delivery']);
  });
});
