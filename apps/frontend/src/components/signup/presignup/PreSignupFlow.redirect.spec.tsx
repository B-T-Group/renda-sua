import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import {
  applyServerSignupDraft,
  completeManualSignupDraft,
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
  identifyManualSignup: jest.fn(),
  saveServerSignupDraft: jest.fn().mockResolvedValue({ draftId: 'draft-1' }),
  verifyExistingLoginOtp: jest.fn().mockResolvedValue({ success: true }),
  verifyManualSignupCode: jest.fn().mockResolvedValue({ flowId: 'flow-1' }),
}));

function Where() {
  const location = useLocation();
  return <div data-testid="where">{location.pathname}</div>;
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
                activities: role === 'business' ? ['store'] : [],
                businessName: role === 'business' ? 'Baba' : '',
                referralCode: '',
                country: 'CA',
                acceptedTerms: true,
                draftId: 'draft-1',
              }}
            />
          }
        />
        <Route path="/app" element={<div data-testid="where">/app</div>} />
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

describe('PreSignupFlow manual signup redirects', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    window.scrollTo = jest.fn();
  });

  it.each(['business', 'client'] as const)(
    'opens the app after creating a %s account with an email code',
    async (role) => {
      start(false, role);
      await submitCode();
      expect(verifyManualSignupCode).toHaveBeenCalledWith(
        'attempt-1',
        '123456'
      );
      fireEvent.change(
        await screen.findByTestId('presignup-manual-first-name'),
        { target: { value: 'Sam' } }
      );
      fireEvent.change(screen.getByTestId('presignup-manual-last-name'), {
        target: { value: 'B' },
      });
      fireEvent.click(screen.getByTestId('presignup-manual-finish'));
      expect((await screen.findByTestId('where')).textContent).toBe('/app');
      expect(completeManualSignupDraft).toHaveBeenCalledWith(
        expect.objectContaining({ flowId: 'flow-1', draftId: 'draft-1' })
      );
    }
  );

  it('opens the app after adding the business to an existing account', async () => {
    start(true);
    await submitCode();
    const confirm = await screen.findByTestId('presignup-add-business-confirm');
    expect(verifyExistingLoginOtp).toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(screen.getByTestId('where').textContent).toBe('/app')
    );
    expect(applyServerSignupDraft).toHaveBeenCalledWith(null, 'draft-1');
  });
});
