import { describe, expect, it } from 'vitest';
import {
  agentTutorialKey,
  markTutorialSeen,
  unseenTutorialTracks,
} from './agentTutorialSeen';

describe('agent tutorial seen state', () => {
  it('is stored per user and per track', async () => {
    expect(agentTutorialKey('u1', 'delivery')).toBe(
      'agent_earn_tutorial_seen_v1:u1:delivery'
    );
    expect(
      await unseenTutorialTracks('u1', ['delivery', 'commercial'])
    ).toEqual(['delivery', 'commercial']);
    await markTutorialSeen('u1', ['delivery']);
    expect(
      await unseenTutorialTracks('u1', ['delivery', 'commercial'])
    ).toEqual(['commercial']);
    expect(await unseenTutorialTracks('u2', ['delivery'])).toEqual([
      'delivery',
    ]);
  });
});
