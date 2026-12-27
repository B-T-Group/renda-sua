import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import { useTrackSiteEvent } from '../../hooks/useTrackSiteEvent';
import { postAuthFunnelSiteEvent } from '../../utils/authFunnelTracking';
import {
  FOR_BUSINESS_PAGE_VIEWED,
  postForBusinessSiteEvent,
} from '../../utils/forBusinessTracking';
import AnalyticsInit from './AnalyticsInit';
import PostHogIdentityTracker from './PostHogIdentityTracker';

const mockPost = jest.fn();
let mockAuth: Record<string, unknown>;
let mockProfile: Record<string, unknown>;

jest.mock('../../utils/posthog', () => ({
  initPostHog: jest.fn(),
  capturePostHogPageView: jest.fn(),
  capturePostHogEvent: jest.fn(),
  identifyPostHogUser: jest.fn(),
  resetPostHogUserIfIdentified: jest.fn(),
}));
jest.mock('../../contexts/SessionAuthContext', () => ({
  useSessionAuth: () => mockAuth,
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => mockProfile,
}));
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({ post: mockPost }),
}));

const posthog = require('../../utils/posthog') as Record<string, jest.Mock>;

function Tracker() {
  const { trackSiteEvent } = useTrackSiteEvent();
  return (
    <button
      onClick={() =>
        void trackSiteEvent({
          eventType: 'search.results_shown',
          subjectType: 'inventory_item',
          subjectId: 'item-1',
          metadata: { count: 2 },
        })
      }
    >
      track
    </button>
  );
}

describe('PostHog web integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPost.mockResolvedValue({});
    mockAuth = {
      isAuthenticated: true,
      isLoading: false,
      isSessionReady: true,
      user: { sub: 'auth0|legacy' },
    };
    mockProfile = {
      profile: {
        id: 'user-1',
        email: 'person@example.com',
        user_type_id: 'client',
        country: 'CM',
        preferred_language: 'fr',
      },
      userType: 'client',
    };
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => cleanup());

  it('initializes and captures page views on route changes', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <AnalyticsInit />
        <Link to="/cart">cart</Link>
      </MemoryRouter>
    );
    expect(posthog.initPostHog).toHaveBeenCalled();
    expect(posthog.capturePostHogPageView).toHaveBeenCalledTimes(1);

    window.history.pushState({}, '', '/cart');
    fireEvent.click(screen.getByText('cart'));
    expect(posthog.capturePostHogPageView).toHaveBeenCalledTimes(2);
    expect(posthog.capturePostHogPageView).toHaveBeenLastCalledWith(
      expect.stringContaining('/cart')
    );
  });

  it('identifies the profile user and resets when signed out', () => {
    mockAuth = { ...mockAuth, isLoading: true };
    const view = render(<PostHogIdentityTracker />);
    expect(posthog.identifyPostHogUser).not.toHaveBeenCalled();
    expect(posthog.resetPostHogUserIfIdentified).not.toHaveBeenCalled();

    mockAuth = { ...mockAuth, isLoading: false };
    view.rerender(<PostHogIdentityTracker />);
    expect(posthog.identifyPostHogUser).toHaveBeenCalledWith('user-1', {
      user_type: 'client',
      country_code: 'CM',
      preferred_language: 'fr',
    });

    mockAuth = { ...mockAuth, isAuthenticated: false, user: undefined };
    view.rerender(<PostHogIdentityTracker />);
    expect(posthog.resetPostHogUserIfIdentified).toHaveBeenCalledTimes(1);
  });

  it('mirrors all web site-event paths', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({}) as never;
    try {
      render(<Tracker />);
      await act(async () => {
        fireEvent.click(screen.getByText('track'));
      });
      expect(posthog.capturePostHogEvent).toHaveBeenCalledWith(
        'search.results_shown',
        { count: 2, subject_type: 'inventory_item', subject_id: 'item-1' }
      );
      expect(mockPost).toHaveBeenCalledTimes(1);

      await postAuthFunnelSiteEvent({
        eventType: 'auth_intent_completed',
        metadata: { entry: 'cart' },
      });
      expect(posthog.capturePostHogEvent).toHaveBeenCalledWith(
        'auth_intent_completed',
        { entry: 'cart' }
      );

      postForBusinessSiteEvent(FOR_BUSINESS_PAGE_VIEWED, { locale: 'en' });
      expect(posthog.capturePostHogEvent).toHaveBeenCalledWith(
        FOR_BUSINESS_PAGE_VIEWED,
        { locale: 'en' }
      );
      expect(posthog.capturePostHogEvent).toHaveBeenCalledTimes(3);
    } finally {
      global.fetch = originalFetch;
    }
  });
  it('does not link private guest assistant events to PostHog', async () => {
    mockAuth = { ...mockAuth, isAuthenticated: false, user: undefined };
    function GuestTracker() {
      const { trackSiteEvent } = useTrackSiteEvent();
      return (
        <button
          onClick={() =>
            void trackSiteEvent(
              { eventType: 'search.results_shown' },
              { anonymousId: 'guest-thread' }
            )
          }
        >
          guest
        </button>
      );
    }
    render(<GuestTracker />);
    await act(async () => {
      fireEvent.click(screen.getByText('guest'));
    });
    expect(posthog.capturePostHogEvent).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledWith(
      '/track-site-event',
      { eventType: 'search.results_shown' },
      { headers: { 'X-Anonymous-Id': 'guest-thread' } }
    );
  });
});
