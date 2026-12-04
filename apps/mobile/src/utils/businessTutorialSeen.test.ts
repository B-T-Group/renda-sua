import { describe, expect, it } from 'vitest';
import {
  businessTutorialKey,
  markBusinessTutorialSeen,
  unseenBusinessTutorialTracks,
} from './businessTutorialSeen';

describe('business tutorial seen state', () => {
  it('is stored per user and per track', async () => {
    expect(businessTutorialKey('u1', 'sell')).toBe('business_focus_tutorial_seen_v1:u1:sell');
    expect(await unseenBusinessTutorialTracks('b1', ['sell', 'rent'])).toEqual(['sell', 'rent']);
    await markBusinessTutorialSeen('b1', ['sell']);
    // Switching from Sell to Both later shows only the Rent cards.
    expect(await unseenBusinessTutorialTracks('b1', ['sell', 'rent'])).toEqual(['rent']);
    expect(await unseenBusinessTutorialTracks('b2', ['sell'])).toEqual(['sell']);
  });
});
