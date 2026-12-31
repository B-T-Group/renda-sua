import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyPendingBusinessDraft,
  dismissPendingBusinessDraft,
  preparePendingBusinessDraft,
} from './pendingBusinessDraftService';
import {
  loadMobilePresignupDraft,
  saveMobilePresignupDraft,
  trackMobilePresignupSync,
  type MobilePresignupRole,
} from './signupDraftService';
import {
  getPendingBusinessDraft,
  setPendingBusinessDraft,
  subscribePendingBusinessDraft,
} from '../utils/pendingBusinessDraft';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

const mocks = vi.hoisted(() => ({
  mem: new Map<string, unknown>(),
  post: vi.fn(),
}));

vi.mock('../config/auth0', () => ({
  getApiUrl: () => 'https://api.example.com',
}));
vi.mock('./apiClient', () => ({ api: { post: mocks.post } }));
vi.mock('./storage/StorageService', () => ({
  default: {
    getObject: vi.fn(async (key: string) => mocks.mem.get(key) ?? null),
    setObject: vi.fn(async (key: string, value: unknown) => {
      mocks.mem.set(key, value);
    }),
    remove: vi.fn(async (key: string) => {
      mocks.mem.delete(key);
    }),
  },
}));

async function saveDraft(
  role: MobilePresignupRole = 'business',
  now = Date.now()
) {
  await saveMobilePresignupDraft(
    {
      role,
      activities: ['store'],
      businessName: 'Atelier Douala',
      referralCode: '',
      country: 'CM',
      draftId: 'draft/1',
    },
    now
  );
}

describe('pending business draft after mobile sign-in', () => {
  beforeEach(() => {
    mocks.mem.clear();
    mocks.post.mockReset();
    setPendingBusinessDraft(null);
  });

  it('uses the pending draft returned by social sign-in', async () => {
    await saveDraft();
    const listener = vi.fn();
    const unsubscribe = subscribePendingBusinessDraft(listener);
    await preparePendingBusinessDraft('user-1', {
      kind: 'social',
      pendingDraftId: 'server-draft',
      pendingBusinessName: 'Server Shop',
    });
    unsubscribe();
    const expected = {
      draftId: 'server-draft',
      name: 'Server Shop',
      userId: 'user-1',
    };
    expect(getPendingBusinessDraft()).toEqual(expected);
    expect(listener).toHaveBeenLastCalledWith(expected);
  });

  it('offers the saved business after manual sign-in and applies it on confirmation', async () => {
    await saveDraft();
    await preparePendingBusinessDraft('user-1', { kind: 'manual' });
    const pending = getPendingBusinessDraft();
    expect(pending).toEqual({
      draftId: 'draft/1',
      name: 'Atelier Douala',
      userId: 'user-1',
    });
    expect(mocks.post).not.toHaveBeenCalled();

    mocks.post.mockResolvedValue({
      success: true,
      business: { id: 'b1', name: 'Atelier Douala' },
      locationId: null,
    });
    await expect(applyPendingBusinessDraft(pending!)).resolves.toEqual({
      status: 'applied',
    });
    expect(mocks.post).toHaveBeenCalledWith(
      '/auth/signup-drafts/draft%2F1/apply',
      {}
    );
    expect(getPendingBusinessDraft()).toBeNull();
    expect(await loadMobilePresignupDraft()).toBeNull();
  });

  it('offers the saved business for social sign-in from Login', async () => {
    await saveDraft();
    await preparePendingBusinessDraft('user-1', {
      kind: 'social',
      fromLogin: true,
    });
    expect(getPendingBusinessDraft()?.draftId).toBe('draft/1');
  });

  it('respects a social response that suppresses the prompt', async () => {
    await saveDraft();
    await preparePendingBusinessDraft('user-1', {
      kind: 'social',
      fromLogin: false,
    });
    expect(getPendingBusinessDraft()).toBeNull();
  });

  it('does not prompt after creating a new account', async () => {
    await saveDraft();
    await preparePendingBusinessDraft('user-1', { kind: 'new_signup' });
    expect(getPendingBusinessDraft()).toBeNull();
    expect(await loadMobilePresignupDraft()).toBeNull();
  });

  it.each(['client', 'agent'] as const)(
    'does not prompt for a %s draft',
    async (role) => {
      await saveDraft(role);
      await preparePendingBusinessDraft('user-1', { kind: 'manual' });
      expect(getPendingBusinessDraft()).toBeNull();
    }
  );

  it('does not prompt for an expired draft', async () => {
    await saveDraft('business', Date.now() - 25 * 60 * 60 * 1000);
    await preparePendingBusinessDraft('user-1', { kind: 'manual' });
    expect(getPendingBusinessDraft()).toBeNull();
  });

  it('waits for an in-flight draft save', async () => {
    let finish!: () => void;
    void trackMobilePresignupSync(
      new Promise<void>((resolve) => {
        finish = resolve;
      }).then(() => saveDraft())
    );
    const preparing = preparePendingBusinessDraft('user-1', { kind: 'manual' });
    finish();
    await preparing;
    expect(getPendingBusinessDraft()?.draftId).toBe('draft/1');
  });

  it('does not show a prompt if the session ended', async () => {
    await saveDraft();
    await preparePendingBusinessDraft(
      'user-1',
      { kind: 'manual' },
      () => false
    );
    expect(getPendingBusinessDraft()).toBeNull();
  });

  it('dismisses without adding the business', async () => {
    await saveDraft();
    await preparePendingBusinessDraft('user-1', { kind: 'manual' });
    const pending = getPendingBusinessDraft()!;
    dismissPendingBusinessDraft(pending);
    expect(getPendingBusinessDraft()).toBeNull();
    await expect(applyPendingBusinessDraft(pending)).resolves.toEqual({
      status: 'failed',
    });
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('keeps the prompt after a failure so the user can retry', async () => {
    await saveDraft();
    await preparePendingBusinessDraft('user-1', { kind: 'manual' });
    const pending = getPendingBusinessDraft()!;
    mocks.post.mockRejectedValueOnce(new Error('Network error'));
    await expect(applyPendingBusinessDraft(pending)).rejects.toThrow(
      'Network error'
    );
    expect(getPendingBusinessDraft()).toEqual(pending);
  });

  it('reports an existing business without overwriting it', async () => {
    await saveDraft();
    await preparePendingBusinessDraft('user-1', { kind: 'manual' });
    mocks.post.mockResolvedValue({
      success: false,
      code: 'BUSINESS_ALREADY_EXISTS',
      existingBusiness: { id: 'b1', name: 'Existing Shop' },
    });
    await expect(
      applyPendingBusinessDraft(getPendingBusinessDraft()!)
    ).resolves.toEqual({
      status: 'already_exists',
      existingName: 'Existing Shop',
    });
    expect(getPendingBusinessDraft()).toBeNull();
  });

  it('has English and French prompt copy', () => {
    expect(en.presignup.addBusinessTitle).toBe('Add {{name}} to your account?');
    expect(fr.presignup.addBusinessTitle).toContain(
      'Ajouter {{name}} à votre compte'
    );
    expect(fr.presignup.addBusinessConfirm).toBe('Ajouter le commerce');
    expect(fr.presignup.addBusinessNotNow).toBe('Pas maintenant');
  });
});
