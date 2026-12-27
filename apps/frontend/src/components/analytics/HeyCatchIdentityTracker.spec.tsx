import { cleanup, render } from '@testing-library/react';
import HeyCatchIdentityTracker from './HeyCatchIdentityTracker';
import { identifyHeyCatchUser, resetHeyCatchUser } from '../../utils/heycatch';

let mockAuth: Record<string, unknown>;
let mockProfile: Record<string, unknown>;

jest.mock('../../utils/heycatch', () => ({
  identifyHeyCatchUser: jest.fn(),
  resetHeyCatchUser: jest.fn(),
}));
jest.mock('../../contexts/SessionAuthContext', () => ({
  useSessionAuth: () => mockAuth,
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => mockProfile,
}));

describe('HeyCatchIdentityTracker', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuth = {
      isAuthenticated: false,
      isLoading: true,
      isSessionReady: false,
    };
    mockProfile = {
      profile: {
        id: 'user-1',
        email: 'jane@example.com',
        first_name: 'Jane',
        user_type_id: 'business',
        country: 'CM',
        preferred_language: 'fr',
        created_at: '2026-12-01T00:00:00.000Z',
      },
      userType: 'business',
    };
  });
  afterEach(() => cleanup());

  it('waits for the session, identifies the profile and resets on sign-out', () => {
    const view = render(<HeyCatchIdentityTracker />);
    expect(identifyHeyCatchUser).not.toHaveBeenCalled();
    expect(resetHeyCatchUser).not.toHaveBeenCalled();

    mockAuth = {
      isAuthenticated: true,
      isLoading: false,
      isSessionReady: true,
    };
    view.rerender(<HeyCatchIdentityTracker />);
    expect(identifyHeyCatchUser).toHaveBeenCalledWith(
      'user-1',
      { user_type: 'business', country_code: 'CM', preferred_language: 'fr' },
      '2026-12-01T00:00:00.000Z'
    );

    mockAuth = {
      isAuthenticated: false,
      isLoading: false,
      isSessionReady: true,
    };
    view.rerender(<HeyCatchIdentityTracker />);
    expect(resetHeyCatchUser).toHaveBeenCalledTimes(1);
  });
});
