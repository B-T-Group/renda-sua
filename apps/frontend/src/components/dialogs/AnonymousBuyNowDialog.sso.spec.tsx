import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import AnonymousBuyNowDialog from './AnonymousBuyNowDialog';
import * as signupDraftApi from '../../utils/signupDraftApi';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_k: string, def?: string) => def || _k,
    i18n: { language: 'en' },
  }),
}));

jest.mock('@auth0/auth0-react', () => ({
  useAuth0: () => ({ loginWithRedirect: jest.fn() }),
}));

jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({ post: jest.fn(), get: jest.fn() }),
}));

jest.mock('../../hooks/useTrackSiteEvent', () => ({
  useTrackSiteEvent: () => ({ trackSiteEvent: jest.fn() }),
}));

jest.mock('../../hooks/useAuthFunnelTracking', () => ({
  useAuthFunnelTracking: () => ({ trackAuthGateShown: jest.fn() }),
}));

jest.mock('../../contexts/AuthGateContext', () => ({
  useAuthGate: () => ({ flagOn: false, requireAuth: jest.fn() }),
}));

jest.mock('../../contexts/MarketContext', () => ({
  useMarket: () => ({ selectedMarket: { countryCode: 'CM', name: 'Cameroon' } }),
}));

jest.mock('../auth/LoginMethodDialog', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../auth/SocialAuthButtons', () => ({
  __esModule: true,
  default: ({
    returnTo,
    onBeforeStart,
  }: {
    returnTo?: string;
    onBeforeStart?: (provider: 'google' | 'apple') => Promise<string | null | undefined>;
  }) => (
    <button
      type="button"
      data-testid="mock-google-checkout"
      data-return-to={returnTo}
      onClick={() => void onBeforeStart?.('google')}
    >
      Continue with Google
    </button>
  ),
}));

describe('AnonymousBuyNowDialog SSO checkout intent', () => {
  it('saves checkoutIntent to server signup draft before SSO redirect', async () => {
    const spy = jest.spyOn(signupDraftApi, 'saveServerSignupDraft').mockResolvedValue({
      success: true,
      draftId: 'opaque_checkout_draft_1',
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    render(
      <MemoryRouter>
        <AnonymousBuyNowDialog
          open
          inventoryItemId="inv-42"
          variantId="var-7"
          item={{
            title: 'Fresh Plantains',
            priceText: '2 500 XAF',
            quantity: 3,
          }}
          onClose={jest.fn()}
        />
      </MemoryRouter>
    );

    const btn = screen.getByTestId('mock-google-checkout');
    expect(btn.getAttribute('data-return-to')).toBe(
      '/items/inv-42/place_order?anon=1&variantId=var-7&quantity=3'
    );

    fireEvent.click(btn);

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({
        persona: 'client',
        country: 'CM',
        acceptedTerms: true,
        checkoutIntent: {
          inventoryItemId: 'inv-42',
          quantity: 3,
          variantId: 'var-7',
          returnTo: '/items/inv-42/place_order?anon=1&variantId=var-7&quantity=3',
        },
      });
    });
  });
});
