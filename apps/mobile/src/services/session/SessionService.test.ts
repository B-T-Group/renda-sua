import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../auth0DirectService', () => ({
  default: {
    setActiveRefreshTokenKey: vi.fn(),
    logout: vi.fn(),
    clearSessionTokens: vi.fn(),
    refreshAccessTokenDetailed: vi.fn(),
    getUserInfo: vi.fn(),
    getUser: vi.fn(),
    syncSessionUserAndAccessToken: vi.fn(),
  },
}));
vi.mock('../biometric/BiometricService', () => ({
  default: {
    authenticate: vi.fn(),
    isSupported: vi.fn(),
    isEnrolled: vi.fn(),
  },
}));
vi.mock('../savedAccount/SavedAccountService', () => ({
  default: {
    findById: vi.fn(),
    setBiometricEnabled: vi.fn(),
    getActiveRefreshTokenKey: vi.fn(),
    setActiveRefreshTokenKey: vi.fn(),
    setActiveSavedAccountId: vi.fn(),
    migrateAccountSecureStoreKey: vi.fn(async (a: unknown) => a),
    touchLastUsed: vi.fn(),
  },
}));
vi.mock('../storage/SecureStorageService', () => ({
  default: {
    isAvailable: () => true,
    getRefreshToken: vi.fn(),
    setRefreshToken: vi.fn(),
    deleteRefreshToken: vi.fn(),
  },
}));
vi.mock('../../config/envSwitch', () => ({
  getEffectiveEnv: () => 'prod',
  registerEnvChangeListener: vi.fn(),
}));
vi.mock('../notificationRegistrationService', () => ({
  syncExpoPushTokenWithBackend: vi.fn(),
}));
vi.mock('../../utils/activePersonaStorage', () => ({
  clearActivePersonaStorage: vi.fn(),
}));

import Auth0DirectService from '../auth0DirectService';
import BiometricService from '../biometric/BiometricService';
import SavedAccountService from '../savedAccount/SavedAccountService';
import SecureStorageService from '../storage/SecureStorageService';
import { SessionService } from './SessionService';
import type { SavedAccount } from '../../types/savedAccount';
import type { RootStore } from '../../stores/RootStore';

const account: SavedAccount = {
  id: 'acc-1',
  environment: 'prod',
  userId: 'user-1',
  displayName: 'Ada',
  email: 'ada@example.com',
  lastUsedAt: 1,
  biometricEnabled: false,
  secureStoreKey: 'secure-key',
  createdAt: 1,
};

function createStore(overrides?: {
  activeSavedAccountId?: string | null;
  refreshToken?: string;
}) {
  const auth = {
    activeSavedAccountId:
      overrides && 'activeSavedAccountId' in overrides
        ? overrides.activeSavedAccountId
        : 'acc-1',
    biometricPromptPending: true,
    tokens: { refreshToken: overrides?.refreshToken },
    setBiometricPromptPending(pending: boolean) {
      this.biometricPromptPending = pending;
    },
  };
  return {
    auth,
    savedAccounts: { hydrate: vi.fn(async () => undefined) },
  } as unknown as RootStore;
}

describe('SessionService.enableBiometricsForActiveAccount', () => {
  let service: SessionService;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    vi.mocked(SavedAccountService.findById).mockResolvedValue(account);
    vi.mocked(SavedAccountService.setBiometricEnabled).mockResolvedValue(undefined);
    vi.mocked(BiometricService.authenticate).mockResolvedValue({ ok: true });
    vi.mocked(SecureStorageService.getRefreshToken).mockResolvedValue('rt-stored');
    vi.mocked(SecureStorageService.setRefreshToken).mockResolvedValue(true);
    service = new SessionService();
  });

  it('enables biometrics and dismisses the prompt after Face ID succeeds', async () => {
    const store = createStore();
    service.bind(store);

    const ok = await service.enableBiometricsForActiveAccount();

    expect(ok).toBe(true);
    expect(SavedAccountService.setBiometricEnabled).toHaveBeenCalledWith('acc-1', true);
    expect(SecureStorageService.setRefreshToken).not.toHaveBeenCalled();
    expect(store.auth.biometricPromptPending).toBe(false);
  });

  it('dismisses the prompt even when Face ID is cancelled so the user is not stuck', async () => {
    vi.mocked(BiometricService.authenticate).mockResolvedValue({
      ok: false,
      reason: 'cancelled',
    });
    const store = createStore();
    service.bind(store);

    const ok = await service.enableBiometricsForActiveAccount();

    expect(ok).toBe(false);
    expect(SavedAccountService.setBiometricEnabled).not.toHaveBeenCalled();
    expect(store.auth.biometricPromptPending).toBe(false);
  });

  it('retries SecureStore after Face ID then falls back to the in-memory refresh token', async () => {
    vi.useFakeTimers();
    vi.mocked(SecureStorageService.getRefreshToken)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    const store = createStore({ refreshToken: 'rt-memory' });
    service.bind(store);

    const pending = service.enableBiometricsForActiveAccount();
    await vi.advanceTimersByTimeAsync(250);
    const ok = await pending;
    vi.useRealTimers();

    expect(ok).toBe(true);
    expect(SecureStorageService.setRefreshToken).toHaveBeenCalledWith(
      'secure-key',
      'rt-memory'
    );
    expect(SavedAccountService.setBiometricEnabled).toHaveBeenCalledWith('acc-1', true);
    expect(store.auth.biometricPromptPending).toBe(false);
  });

  it('dismisses the prompt when there is no saved account to enable', async () => {
    const store = createStore({ activeSavedAccountId: null });
    service.bind(store);

    const ok = await service.enableBiometricsForActiveAccount();

    expect(ok).toBe(false);
    expect(BiometricService.authenticate).not.toHaveBeenCalled();
    expect(store.auth.biometricPromptPending).toBe(false);
  });

  it('skips a second Face ID prompt when already authenticated', async () => {
    const store = createStore();
    service.bind(store);

    const ok = await service.enableBiometricsForActiveAccount({
      skipAuthentication: true,
    });

    expect(ok).toBe(true);
    expect(BiometricService.authenticate).not.toHaveBeenCalled();
    expect(store.auth.biometricPromptPending).toBe(false);
  });
});

describe('SessionService.switchAccount', () => {
  const current: SavedAccount = { ...account, id: 'acc-1', userId: 'user-1', secureStoreKey: 'key-current' };
  const target: SavedAccount = {
    ...account,
    id: 'acc-2',
    userId: 'user-2',
    displayName: 'Ben',
    secureStoreKey: 'key-target',
    persona: 'business',
  };
  let service: SessionService;

  function switchStore() {
    const auth = {
      activeSavedAccountId: 'acc-1',
      isAuthenticated: true,
      isLoading: false,
      error: null as string | null,
      tokens: { accessToken: 'at-current', expiresAt: 9_999_999_999_999 },
      clearSessionOnly: vi.fn(async () => undefined),
      establishSession: vi.fn(async () => undefined),
      setActiveSavedAccountId: vi.fn(),
      mapAuth0UserToUser: vi.fn((u: { sub: string }) => ({ id: u.sub })),
    };
    return {
      auth,
      persona: { ensureSession: vi.fn(async () => undefined) },
      savedAccounts: { hydrate: vi.fn(async () => undefined) },
    } as unknown as RootStore & { auth: typeof auth };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(SavedAccountService.findById).mockImplementation(async (id: string) =>
      id === 'acc-1' ? current : id === 'acc-2' ? target : null
    );
    vi.mocked(SecureStorageService.getRefreshToken).mockResolvedValue('rt');
    vi.mocked(Auth0DirectService.getUser).mockResolvedValue({ sub: 'user-1' } as never);
    service = new SessionService();
  });

  it('keeps the current session when the target refresh fails (network)', async () => {
    vi.mocked(Auth0DirectService.refreshAccessTokenDetailed).mockResolvedValue({
      ok: false,
      reason: 'network',
    } as never);
    const store = switchStore();
    service.bind(store);

    const ok = await service.switchAccount('acc-2');

    expect(ok).toBe(false);
    expect(store.auth.clearSessionOnly).not.toHaveBeenCalled();
    expect(Auth0DirectService.clearSessionTokens).not.toHaveBeenCalled();
    expect(store.auth.establishSession).not.toHaveBeenCalled();
    // The refresh key points back at the current account.
    expect(vi.mocked(Auth0DirectService.setActiveRefreshTokenKey).mock.calls.at(-1)).toEqual([
      'key-current',
    ]);
    expect(store.auth.error).toBe('savedAccounts.errors.network');
    expect(store.auth.isLoading).toBe(false);
  });

  it('keeps the current session and asks for a fresh sign-in when the target token is dead', async () => {
    vi.mocked(Auth0DirectService.refreshAccessTokenDetailed).mockResolvedValue({
      ok: false,
      reason: 'invalid_grant',
    } as never);
    const store = switchStore();
    service.bind(store);

    const ok = await service.switchAccount('acc-2');

    expect(ok).toBe(false);
    expect(store.auth.clearSessionOnly).not.toHaveBeenCalled();
    expect(SecureStorageService.deleteRefreshToken).toHaveBeenCalledWith('key-target');
    expect(SecureStorageService.deleteRefreshToken).not.toHaveBeenCalledWith('key-current');
    expect(store.auth.error).toBe('savedAccounts.errors.signInRequired');
  });

  it('restores the current access token when user info fails after the refresh', async () => {
    vi.mocked(Auth0DirectService.refreshAccessTokenDetailed).mockResolvedValue({
      ok: true,
      tokens: { access_token: 'at-target', expires_in: 3600 },
    } as never);
    vi.mocked(Auth0DirectService.getUserInfo).mockRejectedValue(new Error('offline'));
    const store = switchStore();
    service.bind(store);

    const ok = await service.switchAccount('acc-2');

    expect(ok).toBe(false);
    expect(store.auth.clearSessionOnly).not.toHaveBeenCalled();
    expect(Auth0DirectService.syncSessionUserAndAccessToken).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: 'at-current', user: { sub: 'user-1' } })
    );
  });

  it('swaps sessions only after the target refresh and user info succeed', async () => {
    vi.mocked(Auth0DirectService.refreshAccessTokenDetailed).mockResolvedValue({
      ok: true,
      tokens: { access_token: 'at-target', expires_in: 3600 },
    } as never);
    vi.mocked(Auth0DirectService.getUserInfo).mockResolvedValue({ sub: 'user-2' } as never);
    const store = switchStore();
    service.bind(store);

    const ok = await service.switchAccount('acc-2');

    expect(ok).toBe(true);
    expect(Auth0DirectService.refreshAccessTokenDetailed).toHaveBeenCalledWith({
      active_persona: 'business',
    });
    const refreshOrder = vi.mocked(Auth0DirectService.refreshAccessTokenDetailed).mock
      .invocationCallOrder[0];
    const clearOrder = vi.mocked(store.auth.clearSessionOnly).mock.invocationCallOrder[0];
    expect(clearOrder).toBeGreaterThan(refreshOrder);
    expect(store.auth.establishSession).toHaveBeenCalled();
    expect(SavedAccountService.setActiveSavedAccountId).toHaveBeenCalledWith('acc-2');
  });

  it('refuses a refresh that answered for a different user', async () => {
    vi.mocked(Auth0DirectService.refreshAccessTokenDetailed).mockResolvedValue({
      ok: true,
      tokens: { access_token: 'at-x', expires_in: 3600 },
    } as never);
    vi.mocked(Auth0DirectService.getUserInfo).mockResolvedValue({ sub: 'user-1' } as never);
    const store = switchStore();
    service.bind(store);

    expect(await service.switchAccount('acc-2')).toBe(false);
    expect(store.auth.clearSessionOnly).not.toHaveBeenCalled();
  });
});
