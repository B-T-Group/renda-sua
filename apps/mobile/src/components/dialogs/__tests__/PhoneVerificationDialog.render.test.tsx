/**
 * Profile > "Verify your phone number": WhatsApp-first send, SMS fallback copy,
 * friendly max-attempts error with a countdown, and one tap = one request.
 */
import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { PaperProvider } from 'react-native-paper';
import i18n from '@/i18n';
import { paperTheme } from '@/theme/paperTheme';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { PhoneVerificationDialog } from '../PhoneVerificationDialog';
import { agentApi } from '../../../services/agentApi';

jest.mock('../../../services/agentApi', () => ({
  agentApi: {
    users: { startPhoneVerification: jest.fn(), verifyPhoneCode: jest.fn() },
  },
}));

const start = jest.mocked(agentApi.users.startPhoneVerification);

// Same nesting as the app: ThemeProvider outside PaperProvider, so Portal content can read the theme.
function renderDialog() {
  return render(
    <ThemeProvider>
      <PaperProvider theme={paperTheme}>
        <I18nextProvider i18n={i18n}>
          <PhoneVerificationDialog
            visible
            phoneNumber="+237670000000"
            onDismiss={jest.fn()}
            onVerified={jest.fn()}
          />
        </I18nextProvider>
      </PaperProvider>
    </ThemeProvider>
  );
}

const sent = (channel: string, fallback = false) => ({
  success: true,
  data: { channel, fallback_used: fallback, requested_channel: 'whatsapp' },
});

beforeEach(() => jest.clearAllMocks());

it('does not send anything until the button is tapped', async () => {
  await renderDialog();
  expect(start).not.toHaveBeenCalled();
});

it('asks for WhatsApp first and says the code was sent on WhatsApp', async () => {
  start.mockResolvedValue(sent('whatsapp') as never);
  await renderDialog();
  await fireEvent.press(await screen.findByText('Send verification code'));
  expect(
    await screen.findByText('We sent a code on WhatsApp to +237 6 70 00 00 00.')
  ).toBeTruthy();
  expect(start).toHaveBeenCalledWith({
    phone_number: '+237670000000',
    channel: 'whatsapp',
  });
});

it('says it was a text message, and why, when WhatsApp fell back to SMS', async () => {
  start.mockResolvedValue(sent('sms', true) as never);
  await renderDialog();
  await fireEvent.press(await screen.findByText('Send verification code'));
  expect(
    await screen.findByText('We sent a code by text message to +237 6 70 00 00 00.')
  ).toBeTruthy();
  expect(
    screen.getByText(
      'WhatsApp isn’t available for this number, so we sent a text message instead.'
    )
  ).toBeTruthy();
});

it('turns max attempts into friendly copy with a countdown and no raw provider text', async () => {
  start.mockRejectedValue(
    Object.assign(
      new Error('Too many code requests for this number. Try again later.'),
      {
        code: 'PHONE_VERIFY_MAX_ATTEMPTS',
        status: 429,
        data: { code: 'PHONE_VERIFY_MAX_ATTEMPTS', retry_after_seconds: 599 },
      }
    )
  );
  await renderDialog();
  await fireEvent.press(await screen.findByText('Send verification code'));
  expect(
    await screen.findByText(
      'You’ve requested too many codes for this number. Please wait before trying again.'
    )
  ).toBeTruthy();
  expect(screen.getByText('Try again in 9:59')).toBeTruthy();
  expect(screen.queryByText(/Max send attempts/i)).toBeNull();
});

it('ignores a second tap while the first send is in flight (one tap = one send)', async () => {
  let resolve!: (v: unknown) => void;
  start.mockReturnValue(new Promise((r) => (resolve = r)) as never);
  await renderDialog();
  const button = await screen.findByText('Send verification code');
  await fireEvent.press(button);
  await fireEvent.press(button);
  await act(async () => resolve(sent('whatsapp')));
  await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
});
