import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { SocialAuthButtons } from './SocialAuthButtons';
import { resetSocialProvidersCache } from '../../utils/socialAuthApi';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_k: string, def: string) => def,
    i18n: { language: 'en' },
  }),
}));

jest.mock('../../utils/posthog', () => ({
  capturePostHogEvent: jest.fn(),
}));

describe('SocialAuthButtons', () => {
  const originalFetch = (global as any).fetch;

  beforeEach(() => {
    resetSocialProvidersCache();
  });

  afterEach(() => {
    (global as any).fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('hides completely when neither Google nor Apple is configured', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, providers: { google: false, apple: false } }),
    });
    (global as any).fetch = fetchMock;

    const { container } = render(<SocialAuthButtons surface="login" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(container.firstChild).toBeNull();
  });

  it('renders both Google and Apple buttons when configured', async () => {
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, providers: { google: true, apple: true } }),
    });

    render(<SocialAuthButtons surface="login" returnTo="/app" />);
    expect(await screen.findByText('Continue with Google')).toBeTruthy();
    expect(await screen.findByText('Continue with Apple')).toBeTruthy();
  });
});
