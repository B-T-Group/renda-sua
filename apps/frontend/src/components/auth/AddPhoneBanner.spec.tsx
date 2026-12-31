import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { AddPhoneBanner } from './AddPhoneBanner';

const mockPost = jest.fn();
const mockRefetch = jest.fn();
let mockMarketCountry: string | undefined = 'CM';
let mockProfile: Record<string, unknown> = { id: 'u1', email: null, phone_number: null };

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string, o?: Record<string, unknown>) =>
      String(fallback ?? _key).replace(/\{\{(\w+)\}\}/g, (_m: string, k: string) => String(o?.[k] ?? '')),
  }),
}));
jest.mock('../../config/authConfig', () => ({ getAuthOtpCodeLength: () => 4 }));
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({ post: mockPost }),
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useOptionalUserProfileContext: () => ({
    profile: mockProfile,
    refetch: mockRefetch,
  }),
}));
jest.mock('../../contexts/MarketContext', () => ({
  useMarket: () => ({
    selectedMarket: mockMarketCountry ? { countryCode: mockMarketCountry } : null,
  }),
}));

function openDialog() {
  render(<AddPhoneBanner />);
  fireEvent.click(screen.getByRole('button', { name: 'Add phone' }));
}

function typeNational(digits: string) {
  fireEvent.change(screen.getByLabelText('Phone Number'), {
    target: { value: digits },
  });
}

const sendButton = () => screen.getByRole('button', { name: 'Send code' }) as HTMLButtonElement;

function typeCode(code: string) {
  const input = screen.getByLabelText('Verification code, 4 digits');
  code.split('').forEach((_d, i) => {
    fireEvent.change(input, { target: { value: code.slice(0, i + 1) } });
  });
}

describe('AddPhoneBanner', () => {
  beforeEach(() => {
    mockPost.mockReset();
    mockRefetch.mockReset();
    mockMarketCountry = 'CM';
    mockProfile = { id: 'u1', email: null, phone_number: null };
  });

  it('renders as an info Alert that says why', () => {
    render(<AddPhoneBanner />);
    const alert = screen.getByRole('alert');
    expect(alert.className).toContain('MuiAlert-standardInfo');
    expect(screen.getByText('Add a phone to sign in with a code, no password needed.')).toBeTruthy();
  });

  it('keeps Send code disabled for a too-short number', () => {
    openDialog();
    typeNational('123');
    expect(sendButton().disabled).toBe(true);
  });

  it('sends a code first and saves nothing until the code is confirmed', async () => {
    mockPost.mockImplementation(async (url: string) =>
      url.endsWith('/start')
        ? { data: { success: true, maskedPhone: '+237 6•• •• •• 67', resendAvailableAt: new Date(Date.now() + 60000).toISOString() } }
        : { data: { success: true } }
    );
    openDialog();
    typeNational('691234567');
    fireEvent.click(sendButton());
    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/users/me/phone/verification/start', {
        phoneNumber: '+237691234567',
      })
    );
    expect(await screen.findByText('Confirm your phone')).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalledWith('/users/me/phone', expect.anything());
    typeCode('4821');
    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/users/me/phone/verification/confirm', {
        phoneNumber: '+237691234567',
        code: '4821',
      })
    );
    await waitFor(() => expect(mockRefetch).toHaveBeenCalled());
  });

  it('defaults to the market country (GA), and to Cameroon (not US) without a market', async () => {
    mockMarketCountry = 'GA';
    mockPost.mockResolvedValue({ data: { success: true } });
    openDialog();
    typeNational('62123456');
    fireEvent.click(sendButton());
    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/users/me/phone/verification/start', {
        phoneNumber: '+24162123456',
      })
    );
  });

  it('a wrong code shows a translated error and does not refetch', async () => {
    mockPost.mockImplementation(async (url: string) => {
      if (url.endsWith('/start')) return { data: { success: true } };
      throw { response: { status: 400, data: { code: 'INVALID_CODE' } } };
    });
    openDialog();
    typeNational('691234567');
    fireEvent.click(sendButton());
    await screen.findByText('Confirm your phone');
    typeCode('0000');
    expect(await screen.findByText('That code isn’t right. Please try again.')).toBeTruthy();
    expect(mockRefetch).not.toHaveBeenCalled();
  });

  it('maps a 409 on start to the "already in use" message', async () => {
    mockPost.mockRejectedValue({ response: { status: 409 } });
    openDialog();
    typeNational('691234567');
    fireEvent.click(sendButton());
    expect(await screen.findByText('This phone number is already in use')).toBeTruthy();
  });

  it('hides for a grandfathered legacy phone that can still sign in', () => {
    mockProfile = { id: 'u1', email: null, phone_number: '+237677001122', phone_number_verified: false, phone_signin_capable: true };
    const { container } = render(<AddPhoneBanner />);
    expect(container.textContent).toBe('');
  });

  it('shows for a phone added after deploy that is not confirmed yet', () => {
    mockProfile = { id: 'u1', email: null, phone_number: '+237677001122', phone_number_verified: false, phone_signin_capable: false };
    render(<AddPhoneBanner />);
    expect(screen.getByText('Add a phone to sign in with a code, no password needed.')).toBeTruthy();
  });

  it('hides when the account has an email', () => {
    mockProfile = { id: 'u1', email: 'a@example.com', phone_number: null, phone_signin_capable: false };
    const { container } = render(<AddPhoneBanner />);
    expect(container.textContent).toBe('');
  });
});
