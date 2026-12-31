import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearMobilePresignupDraft,
  loadMobilePresignupDraft,
  PRESIGNUP_TTL_MS,
  saveMobilePresignupDraft,
} from './signupDraftService';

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
