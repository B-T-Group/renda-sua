import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearMobilePresignupDraft,
  loadMobilePresignupDraft,
  PRESIGNUP_TTL_MS,
  saveMobilePresignupDraft,
  saveServerSignupDraftMobile,
} from './signupDraftService';

vi.mock('../config/auth0', () => ({
  getApiUrl: () => 'https://api.example.com',
}));

const mem = new Map<string, string>();

vi.mock('./storage/StorageService', () => ({
  default: {
    getObject: vi.fn(async (key: string) => {
      const raw = mem.get(key);
      return raw ? JSON.parse(raw) : null;
    }),
    setObject: vi.fn(async (key: string, val: unknown) => {
      mem.set(key, JSON.stringify(val));
    }),
    remove: vi.fn(async (key: string) => {
      mem.delete(key);
    }),
  },
}));

describe('signupDraftService local 24 h cache', () => {
  beforeEach(() => {
    mem.clear();
  });

  it('saves and loads business presignup draft within 24 hours', async () => {
    const now = 1_700_000_000_000;
    await saveMobilePresignupDraft(
      {
        role: 'business',
        activities: ['store', 'restaurant'],
        businessName: 'Atelier Douala',
        referralCode: 'REF123',
        country: 'CM',
        storeLocation: {
          street: '10 Rue Joss',
          city: 'Douala',
          region: 'Littoral',
        },
        acceptedTerms: true,
        draftId: 'opaque_draft_id',
      },
      now
    );

    const loaded = await loadMobilePresignupDraft(now + 60_000);
    expect(loaded).not.toBeNull();
    expect(loaded?.businessName).toBe('Atelier Douala');
    expect(loaded?.storeLocation?.city).toBe('Douala');
    expect(loaded?.draftId).toBe('opaque_draft_id');
  });

  it('expires drafts older than 24 hours', async () => {
    const now = 1_700_000_000_000;
    await saveMobilePresignupDraft(
      {
        role: 'business',
        activities: ['store'],
        businessName: 'Old Shop',
        referralCode: '',
        country: 'CM',
      },
      now
    );

    const loaded = await loadMobilePresignupDraft(now + PRESIGNUP_TTL_MS + 1000);
    expect(loaded).toBeNull();
  });

  it('clears saved draft', async () => {
    await saveMobilePresignupDraft({
      role: 'agent',
      activities: [],
      businessName: '',
      referralCode: '',
      country: 'CM',
      agentFocus: 'both',
    });
    await clearMobilePresignupDraft();
    expect(await loadMobilePresignupDraft()).toBeNull();
  });
});

describe('saveServerSignupDraftMobile checkoutIntent', () => {
  it('posts checkoutIntent to /auth/signup-drafts and returns opaque draftId', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        draftId: 'opaque_mob_checkout_1',
        expiresAt: '2026-12-31T23:59:59.000Z',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const res = await saveServerSignupDraftMobile({
      persona: 'client',
      country: 'CM',
      acceptedTerms: true,
      checkoutIntent: {
        inventoryItemId: 'inv-88',
        quantity: 2,
        returnTo: '/items/inv-88/place_order?anon=1&quantity=2',
      },
    });
    expect(res.draftId).toBe('opaque_mob_checkout_1');
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body)).toMatchObject({
      persona: 'client',
      country: 'CM',
      acceptedTerms: true,
      checkoutIntent: {
        inventoryItemId: 'inv-88',
        quantity: 2,
      },
    });
    vi.unstubAllGlobals();
  });
});
