import { describe, expect, it, beforeEach, vi } from 'vitest';

vi.mock('../services/storage/StorageService', () => ({
  default: {
    getObject: vi.fn(async () => null),
    setObject: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  },
}));

vi.mock('../utils/ftueExperiments', () => ({
  resolveSkipTimingVariant: vi.fn(async () => 'immediate'),
}));

import { FtueStore } from './FtueStore';
import { ONBOARDING_VERSION } from '../constants/onboarding';

describe('FtueStore', () => {
  let store: FtueStore;

  beforeEach(() => {
    store = new FtueStore();
  });

  it('shows onboarding before hydrate completes as false', () => {
    expect(store.shouldShowOnboarding).toBe(false);
  });

  it('shows onboarding after hydrate with empty state', async () => {
    await store.hydrate();
    expect(store.shouldShowOnboarding).toBe(true);
  });

  it('hides onboarding after completion', async () => {
    await store.hydrate();
    await store.completeOnboarding('completed', 'buy');
    expect(store.shouldShowOnboarding).toBe(false);
    expect(store.completedVersion).toBe(ONBOARDING_VERSION);
    expect(store.personaIntent).toBe('buy');
  });

  it('markCompletedIfNeeded only completes never-finished onboarding', async () => {
    await store.hydrate();
    await store.markCompletedIfNeeded();
    expect(store.completedVersion).toBe(ONBOARDING_VERSION);

    store.completedVersion = ONBOARDING_VERSION - 1;
    await store.markCompletedIfNeeded();
    expect(store.completedVersion).toBe(ONBOARDING_VERSION - 1);
  });

  it('records product views', async () => {
    await store.hydrate();
    await store.recordProductView();
    await store.recordProductView();
    expect(store.browseCounters.productViews).toBe(2);
    expect(store.browseCounters.sessionProductViews).toBe(2);
  });

  it('respects nudge dismissal cooldown', async () => {
    await store.hydrate();
    expect(store.isNudgeEligible('sell-here')).toBe(true);
    await store.dismissNudge('sell-here');
    expect(store.isNudgeEligible('sell-here')).toBe(false);
  });

  it('shows the role intro once per role, only after hydrate', async () => {
    expect(store.shouldShowRoleIntro('agent')).toBe(false);
    await store.hydrate();
    expect(store.shouldShowRoleIntro('agent')).toBe(true);
    await store.markRoleIntroSeen('agent');
    expect(store.shouldShowRoleIntro('agent')).toBe(false);
    expect(store.shouldShowRoleIntro('business')).toBe(true);
  });

  it('keeps role intro seen across restarts and clears it on reset', async () => {
    const StorageService = (await import('../services/storage/StorageService')).default;
    vi.mocked(StorageService.getObject).mockResolvedValueOnce({
      completedVersion: ONBOARDING_VERSION,
      completedAt: null,
      outcome: 'completed',
      personaIntent: null,
      nudgeState: {},
      browseCounters: { productViews: 0, sessionProductViews: 0, sessions: 0 },
      roleIntroSeen: { client: '2026-12-04T00:00:00.000Z' },
    });
    await store.hydrate();
    expect(store.shouldShowRoleIntro('client')).toBe(false);
    await store.reset();
    expect(store.shouldShowRoleIntro('client')).toBe(true);
  });

  it('shows the brand intro once per device, only after hydrate', async () => {
    expect(store.shouldShowBrandIntro).toBe(false);
    await store.hydrate();
    expect(store.shouldShowBrandIntro).toBe(true);
    await store.markBrandIntroSeen();
    expect(store.shouldShowBrandIntro).toBe(false);
  });

  it('keeps brand intro seen across restarts', async () => {
    const StorageService = (await import('../services/storage/StorageService')).default;
    vi.mocked(StorageService.getObject).mockResolvedValueOnce({
      completedVersion: null,
      completedAt: null,
      outcome: null,
      personaIntent: null,
      nudgeState: {},
      browseCounters: { productViews: 0, sessionProductViews: 0, sessions: 0 },
      brandIntroSeen: '2026-12-05T15:00:00.000Z',
    });
    await store.hydrate();
    expect(store.shouldShowBrandIntro).toBe(false);
  });
});
