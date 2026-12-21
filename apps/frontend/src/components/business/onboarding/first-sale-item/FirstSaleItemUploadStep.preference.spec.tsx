import { act, render, waitFor } from '@testing-library/react';
import React, { StrictMode, useMemo, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import type {
  UserProfile,
  UserProfileContextType,
} from '../../../../contexts/UserProfileContext';
import { useAiImageCleanup } from '../../../../hooks/useAiImageCleanup';
import {
  clearAiImageCleanupPreferenceCache,
  readAiImageCleanupPreference,
} from '../../../../utils/aiImageCleanupPreferenceCache';
import FirstSaleItemUploadStep from './FirstSaleItemUploadStep';

const mockGet = jest.fn();
const mockPatch = jest.fn();

// A new api client object on every render, like an unstable dependency.
jest.mock('../../../../hooks/useApiClient', () => ({
  useApiClient: () => ({
    get: (...args: unknown[]) => mockGet(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
  }),
}));

jest.mock('notistack', () => ({ useSnackbar: () => ({ enqueueSnackbar: jest.fn() }) }));

// The real profile context pulls in ESM-only deps Jest cannot parse; stand in a
// plain context with the same hooks.
jest.mock('../../../../contexts/UserProfileContext', () => {
  const ReactActual = require('react');
  const Ctx = ReactActual.createContext(undefined);
  return {
    UserProfileContext: Ctx,
    useUserProfileContext: () => ReactActual.useContext(Ctx),
    useOptionalUserProfileContext: () => ReactActual.useContext(Ctx) ?? null,
  };
});
const { UserProfileContext } = require('../../../../contexts/UserProfileContext') as {
  UserProfileContext: React.Context<UserProfileContextType | undefined>;
};

const PREF_URL = '/business-items/ai-image-cleanup/preference';

function preferenceGets() {
  return mockGet.mock.calls.filter((c) => c[0] === PREF_URL).length;
}

function makeProfile(userId: string, businessId: string, tokens: number): UserProfile {
  return {
    id: userId,
    identifier: userId,
    email: userId + '@rendasua-test.com',
    first_name: 'T',
    last_name: 'B',
    user_type_id: 'business',
    business: {
      id: businessId,
      user_id: userId,
      name: 'Shop',
      is_verified: true,
      ai_tokens: tokens,
      created_at: '',
      updated_at: '',
    },
  };
}

/**
 * Minimal stand-in for UserProfileProvider that mirrors its real behaviour:
 * the context value is a new object on every provider render, and writing
 * tokens always stores a new profile object.
 */
function FakeProfileProvider({
  initial,
  children,
  expose,
}: {
  initial: UserProfile;
  children: React.ReactNode;
  expose?: (set: (p: UserProfile) => void) => void;
}) {
  const [profile, setProfile] = useState<UserProfile>(initial);
  expose?.(setProfile);
  const updateBusinessAiTokens = (aiTokens: number) => {
    setProfile((prev) => ({
      ...prev,
      business: prev.business ? { ...prev.business, ai_tokens: aiTokens } : prev.business,
    }));
  };
  const value = {
    profile,
    updateBusinessAiTokens,
  } as unknown as UserProfileContextType;
  return (
    <UserProfileContext.Provider value={value}>{children}</UserProfileContext.Provider>
  );
}

function Wrapper({
  children,
  initial = makeProfile('user-1', 'biz-1', 5),
  expose,
}: {
  children: React.ReactNode;
  initial?: UserProfile;
  expose?: (set: (p: UserProfile) => void) => void;
}) {
  return (
    <StrictMode>
      <MemoryRouter>
        <FakeProfileProvider initial={initial} expose={expose}>
          {children}
        </FakeProfileProvider>
      </MemoryRouter>
    </StrictMode>
  );
}

async function settle(ms = 60) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

describe('AI cleanup preference loading on the web add-item photo step', () => {
  beforeEach(() => {
    clearAiImageCleanupPreferenceCache();
    localStorage.clear();
    mockGet.mockReset();
    mockPatch.mockReset();
    mockGet.mockImplementation(async () => ({
      data: { success: true, data: { auto_enhance_enabled: true, ai_tokens: 4 } },
    }));
  });

  it('loads the preference once even though writing the token balance re-renders the profile provider', async () => {
    const view = render(
      <Wrapper>
        <FirstSaleItemUploadStep onComplete={jest.fn()} />
      </Wrapper>
    );
    await waitFor(() => expect(preferenceGets()).toBeGreaterThan(0));
    await settle(200);
    // Re-renders of the step must not re-fetch either.
    view.rerender(
      <Wrapper>
        <FirstSaleItemUploadStep onComplete={jest.fn()} initialFiles={[]} />
      </Wrapper>
    );
    await settle(200);
    expect(preferenceGets()).toBe(1);
  });

  it('shares one request across several mounted consumers and serves later mounts from cache', async () => {
    function Consumer() {
      const { getPreference } = useAiImageCleanup();
      const load = useMemo(() => getPreference, [getPreference]);
      React.useEffect(() => {
        void load();
      }, [load]);
      return null;
    }
    const tree = (extra: boolean) => (
      <Wrapper>
        <FirstSaleItemUploadStep onComplete={jest.fn()} />
        <Consumer />
        <Consumer />
        {extra ? <Consumer /> : null}
      </Wrapper>
    );
    const view = render(tree(false));
    await settle(200);
    expect(preferenceGets()).toBe(1);

    view.rerender(tree(true));
    await settle(100);
    expect(preferenceGets()).toBe(1);
  });

  it('updates the cached value when the preference is saved', async () => {
    let api: ReturnType<typeof useAiImageCleanup> | null = null;
    function Grab() {
      api = useAiImageCleanup();
      return null;
    }
    render(
      <Wrapper>
        <FirstSaleItemUploadStep onComplete={jest.fn()} />
        <Grab />
      </Wrapper>
    );
    await settle(200);
    expect(preferenceGets()).toBe(1);
    expect(readAiImageCleanupPreference('user-1|biz-1|')).toEqual({
      auto_enhance_enabled: true,
      ai_tokens: 4,
    });

    mockPatch.mockResolvedValueOnce({
      data: { success: true, data: { auto_enhance_enabled: false } },
    });
    await act(async () => {
      await api?.setPreference(false);
    });
    expect(readAiImageCleanupPreference('user-1|biz-1|')).toEqual({
      auto_enhance_enabled: false,
      ai_tokens: 4,
    });
    await act(async () => {
      const pref = await api?.getPreference();
      expect(pref.auto_enhance_enabled).toBe(false);
    });
    expect(preferenceGets()).toBe(1);
  });

  it('does not reuse one account cache for another account', async () => {
    let setProfile: ((p: UserProfile) => void) | null = null;
    render(
      <Wrapper expose={(s) => (setProfile = s)}>
        <FirstSaleItemUploadStep onComplete={jest.fn()} />
      </Wrapper>
    );
    await settle(200);
    expect(preferenceGets()).toBe(1);

    mockGet.mockImplementation(async () => ({
      data: { success: true, data: { auto_enhance_enabled: false, ai_tokens: 2 } },
    }));
    await act(async () => {
      setProfile?.(makeProfile('user-2', 'biz-2', 3));
    });
    await settle(200);
    expect(preferenceGets()).toBe(2);
    expect(readAiImageCleanupPreference('user-2|biz-2|')?.ai_tokens).toBe(2);
    expect(readAiImageCleanupPreference('user-1|biz-1|')?.ai_tokens).toBe(4);
  });

  it('does not request the preference when the business has no AI tokens', async () => {
    render(
      <Wrapper initial={makeProfile('user-1', 'biz-1', 0)}>
        <FirstSaleItemUploadStep onComplete={jest.fn()} />
      </Wrapper>
    );
    await settle(100);
    expect(preferenceGets()).toBe(0);
  });
});
