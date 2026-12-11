import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config/envSwitch', () => ({ getEffectiveEnv: () => 'prod' }));
vi.mock('../services/savedAccount/SavedAccountService', () => ({
  default: { listForEnv: vi.fn() },
}));

import SavedAccountService from '../services/savedAccount/SavedAccountService';
import { SavedAccountStore } from './SavedAccountStore';
import type { SavedAccount } from '../types/savedAccount';

const row = (id: string): SavedAccount => ({
  id,
  environment: 'prod',
  userId: 'u-' + id,
  displayName: id,
  email: id + '@example.com',
  lastUsedAt: 1,
  biometricEnabled: false,
  secureStoreKey: 'k-' + id,
  createdAt: 1,
});

describe('SavedAccountStore.hydrate', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the spinner only on the first load', async () => {
    const store = new SavedAccountStore();
    let resolve!: (v: SavedAccount[]) => void;
    vi.mocked(SavedAccountService.listForEnv).mockReturnValue(new Promise((r) => (resolve = r)));
    const p = store.hydrate();
    expect(store.isLoading).toBe(true);
    resolve([row('a')]);
    await p;
    expect(store.isLoading).toBe(false);
    expect(store.accounts.map((a) => a.id)).toEqual(['a']);
  });

  it('keeps the current list (no wipe, no spinner) while it refreshes', async () => {
    const store = new SavedAccountStore();
    vi.mocked(SavedAccountService.listForEnv).mockResolvedValueOnce([row('a'), row('b')]);
    await store.hydrate();

    let resolve!: (v: SavedAccount[]) => void;
    vi.mocked(SavedAccountService.listForEnv).mockReturnValue(new Promise((r) => (resolve = r)));
    const p = store.hydrate();
    expect(store.isLoading).toBe(false);
    expect(store.accounts.map((a) => a.id)).toEqual(['a', 'b']);
    resolve([row('b')]);
    await p;
    expect(store.accounts.map((a) => a.id)).toEqual(['b']);
  });

  it('keeps what was shown when a refresh fails', async () => {
    const store = new SavedAccountStore();
    vi.mocked(SavedAccountService.listForEnv).mockResolvedValueOnce([row('a')]);
    await store.hydrate();
    vi.mocked(SavedAccountService.listForEnv).mockRejectedValueOnce(new Error('disk'));
    await store.hydrate();
    expect(store.accounts.map((a) => a.id)).toEqual(['a']);
    expect(store.hydrated).toBe(true);
  });
});
