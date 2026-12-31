import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import {
  completeManualSignupDraft,
  fetchBusinessOnboardingStatus,
  identifyManualSignup,
  verifyExistingLoginOtp,
  verifyManualSignupCode,
} from '../../../utils/signupDraftApi';
import { PreSignupFlow } from './PreSignupFlow';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string) => fallback ?? _key,
    i18n: { language: 'fr' },
  }),
}));
jest.mock('../../../contexts/SessionAuthContext', () => ({
  useSessionAuth: () => ({
    getAccessToken: jest.fn().mockResolvedValue('session'),
  }),
}));
jest.mock('../../../contexts/MarketContext', () => ({
  useMarket: () => ({ selectedMarket: { countryCode: 'CA', name: 'Canada' } }),
}));
jest.mock('../../../hooks/useCurrentLocation', () => ({
  useCurrentLocation: () => ({ getCurrentLocation: jest.fn() }),
}));
jest.mock('../../common/LanguageSwitcher', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../auth/LoginMethodDialog', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../auth/SocialAuthButtons', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('./PreSignupAddressStep', () => ({
  PreSignupAddressStep: () => null,
}));
jest.mock('../../../utils/signupDraftApi', () => ({
  applyServerSignupDraft: jest.fn().mockResolvedValue({ success: true }),
  completeManualSignupDraft: jest.fn().mockResolvedValue({ success: true }),
  deleteServerSignupDraft: jest.fn().mockResolvedValue(undefined),
  fetchBusinessOnboardingStatus: jest.fn().mockResolvedValue({
    hasBusiness: true,
    hasLocations: true,
    onboardingRequired: false,
    nextStep: 'done',
  }),
  identifyManualSignup: jest.fn(),
  saveServerSignupDraft: jest.fn().mockResolvedValue({ draftId: 'draft-1' }),
  verifyExistingLoginOtp: jest.fn().mockResolvedValue({ success: true }),
  verifyManualSignupCode: jest.fn().mockResolvedValue({ flowId: 'flow-1' }),
}));

function Where() {
  const location = useLocation();
  return <div data-testid="where">{location.pathname + location.search}</div>;
}

function start(existing: boolean, role: 'business' | 'client' = 'business') {
  (identifyManualSignup as jest.Mock).mockResolvedValue({
    status: existing ? 'existing_account' : 'new_account',
    attemptId: 'attempt-1',
  });
  return render(
    <MemoryRouter initialEntries={['/signup']}>
      <Routes>
        <Route
          path="/signup"
          element={
            <PreSignupFlow
              initialStage="account"
              initialChoice={{
                role,
                activities: [],
                businessName: '',
                referralCode: '',
                country: 'CA',
                acceptedTerms: true,
                draftId: 'draft-1',
              }}
            />
          }
        />
        <Route path="/onboarding/business" element={<Where />} />
        <Route path="/app" element={<Where />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

async function submitCode() {
  fireEvent.click(screen.getByTestId('presignup-email-phone'));
  fireEvent.change(await screen.findByTestId('presignup-manual-identifier'), {
    target: { value: 'business@example.com' },
  });
  fireEvent.click(screen.getByTestId('presignup-manual-send-code'));
  fireEvent.change(await screen.findByTestId('presignup-manual-code'), {
    target: { value: '123456' },
  });
  fireEvent.click(screen.getByTestId('presignup-manual-verify-code'));
}

describe('PreSignupFlow manual signup redirects (account-first)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    window.scrollTo = jest.fn();
  });

  it('routes a newly created business account to /onboarding/business', async () => {
    start(false, 'business');
    await submitCode();
    expect(verifyManualSignupCode).toHaveBeenCalledWith('attempt-1', '123456');
    fireEvent.change(await screen.findByTestId('presignup-manual-first-name'), {
      target: { value: 'Sam' },
    });
    fireEvent.change(screen.getByTestId('presignup-manual-last-name'), {
      target: { value: 'B' },
    });
    fireEvent.click(screen.getByTestId('presignup-manual-finish'));
    expect((await screen.findByTestId('where')).textContent).toBe('/onboarding/business');
    expect(completeManualSignupDraft).toHaveBeenCalledWith(
      expect.objectContaining({ flowId: 'flow-1', draftId: 'draft-1' })
    );
  });

  it('routes a newly created client account to /app', async () => {
    start(false, 'client');
    await submitCode();
    fireEvent.change(await screen.findByTestId('presignup-manual-first-name'), {
      target: { value: 'Sam' },
    });
    fireEvent.change(screen.getByTestId('presignup-manual-last-name'), {
      target: { value: 'B' },
    });
    fireEvent.click(screen.getByTestId('presignup-manual-finish'));
    expect((await screen.findByTestId('where')).textContent).toBe('/app');
  });

  it('routes an existing business account to /app?welcome_back=1', async () => {
    (fetchBusinessOnboardingStatus as jest.Mock).mockResolvedValueOnce({
      hasBusiness: true,
      hasLocations: true,
      onboardingRequired: false,
      nextStep: 'done',
    });
    start(true, 'business');
    await submitCode();
    expect(verifyExistingLoginOtp).toHaveBeenCalled();
    expect((await screen.findByTestId('where')).textContent).toBe('/app?welcome_back=1');
  });

  it('routes an existing non-business account signing up as business to /onboarding/business', async () => {
    (fetchBusinessOnboardingStatus as jest.Mock).mockResolvedValueOnce({
      hasBusiness: false,
      hasLocations: false,
      onboardingRequired: false,
      nextStep: 'activities',
    });
    start(true, 'business');
    await submitCode();
    expect((await screen.findByTestId('where')).textContent).toBe('/onboarding/business');
  });
});
