import {
  clearPresignup,
  intentForChoice,
  loadPresignup,
  PRESIGNUP_TTL_MS,
  savePresignup,
  type PresignupChoice,
} from './presignupStorage';

describe('presignupStorage (24 h local cache)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('persists and restores business draft fields including storeLocation and draftId', () => {
    const choice: PresignupChoice = {
      role: 'business',
      activities: ['store', 'restaurant'],
      businessName: 'Chez Maman',
      referralCode: 'AB12CD',
      country: 'CM',
      storeLocation: {
        street: '123 Rue Akwa',
        city: 'Douala',
        region: 'Littoral',
      },
      acceptedTerms: true,
      draftId: 'draft_opaque_123',
      stage: 'account',
    };
    savePresignup(choice);
    const loaded = loadPresignup();
    expect(loaded).not.toBeNull();
    expect(loaded?.businessName).toBe('Chez Maman');
    expect(loaded?.country).toBe('CM');
    expect(loaded?.storeLocation?.city).toBe('Douala');
    expect(loaded?.draftId).toBe('draft_opaque_123');
    expect(loaded?.acceptedTerms).toBe(true);
    expect(intentForChoice(choice)).toBe('business_sell');
  });

  it('expires drafts older than 24 hours', () => {
    const stale = {
      role: 'business',
      activities: ['store'],
      businessName: 'Old Store',
      referralCode: '',
      savedAt: Date.now() - PRESIGNUP_TTL_MS - 1000,
    };
    localStorage.setItem('signupPresignup.v2', JSON.stringify(stale));
    expect(loadPresignup()).toBeNull();
  });

  it('clears storage on clearPresignup', () => {
    savePresignup({
      role: 'agent',
      activities: [],
      businessName: '',
      referralCode: '',
      agentFocus: 'both',
    });
    clearPresignup();
    expect(loadPresignup()).toBeNull();
  });
});
