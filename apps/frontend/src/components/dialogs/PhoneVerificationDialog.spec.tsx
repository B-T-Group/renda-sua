import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import React from 'react';
import { PhoneVerificationDialog } from './PhoneVerificationDialog';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultValue?: string, opts?: Record<string, unknown>) =>
      (typeof defaultValue === 'string' ? defaultValue : key).replace(
        /\{\{(\w+)\}\}/g,
        (_m, k) => String(opts?.[k] ?? '')
      ),
  }),
}));

const mockPost = jest.fn();
const mockClient = { post: (...args: unknown[]) => mockPost(...args) };
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => mockClient,
}));

function renderDialog() {
  return render(
    <PhoneVerificationDialog
      open
      phoneNumber="+237670000000"
      onClose={jest.fn()}
      onVerified={jest.fn()}
    />
  );
}

const sent = (channel: string, fallback = false) => ({
  data: { success: true, data: { channel, fallback_used: fallback } },
});

beforeEach(() => jest.clearAllMocks());

describe('PhoneVerificationDialog', () => {
  it('sends nothing until the button is clicked', () => {
    renderDialog();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('asks for WhatsApp first and says the code was sent on WhatsApp', async () => {
    mockPost.mockResolvedValue(sent('whatsapp'));
    renderDialog();
    fireEvent.click(screen.getByText('Send verification code'));
    expect(
      await screen.findByText('We sent a code on WhatsApp to +237 6 70 00 00 00.')
    ).toBeTruthy();
    expect(mockPost).toHaveBeenCalledWith('/twilio-verify/start', {
      phone_number: '+237670000000',
      channel: 'whatsapp',
    });
    // Twilio can fail over to SMS after accepting the request, so the user can always ask for SMS.
    expect(screen.getByText('Send by text message instead')).toBeTruthy();
  });

  it('explains the SMS fallback', async () => {
    mockPost.mockResolvedValue(sent('sms', true));
    renderDialog();
    fireEvent.click(screen.getByText('Send verification code'));
    expect(
      await screen.findByText('We sent a code by text message to +237 6 70 00 00 00.')
    ).toBeTruthy();
    expect(
      screen.getByText(
        'WhatsApp isn’t available for this number, so we sent a text message instead.'
      )
    ).toBeTruthy();
    expect(screen.queryByText('Send by text message instead')).toBeNull();
  });

  it('shows friendly max-attempts copy with a countdown, not the provider text', async () => {
    mockPost.mockRejectedValue({
      message: 'Request failed with status code 429',
      response: {
        status: 429,
        data: {
          success: false,
          error: 'Too many code requests for this number. Try again later.',
          code: 'PHONE_VERIFY_MAX_ATTEMPTS',
          retry_after_seconds: 599,
        },
      },
    });
    renderDialog();
    fireEvent.click(screen.getByText('Send verification code'));
    expect(
      await screen.findByText(
        'You’ve requested too many codes for this number. Please wait before trying again.'
      )
    ).toBeTruthy();
    expect(screen.getByText('Try again in 9:59')).toBeTruthy();
    expect(screen.queryByText(/Max send attempts/i)).toBeNull();
  });

  it('ignores a second click while the first send is in flight', async () => {
    let resolve!: (v: unknown) => void;
    mockPost.mockReturnValue(new Promise((r) => (resolve = r)));
    renderDialog();
    const button = screen.getByText('Send verification code');
    fireEvent.click(button);
    fireEvent.click(button);
    await act(async () => resolve(sent('whatsapp')));
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
  });
});
