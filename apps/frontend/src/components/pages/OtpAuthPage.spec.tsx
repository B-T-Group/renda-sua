import { ThemeProvider } from '@mui/material/styles';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { theme } from '../../theme/theme';
import OtpAuthPage from './OtpAuthPage';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_k: string, d?: string, o?: Record<string, unknown>) =>
      String(d ?? _k).replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o?.[k] ?? '')),
  }),
}));
jest.mock('../../config/authConfig', () => ({ getAuthOtpCodeLength: () => 4 }));

const mockPost = jest.fn();
const mockClient = { post: (...args: unknown[]) => mockPost(...args) };
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => mockClient,
}));
jest.mock('../../contexts/AuthGateContext', () => ({
  useAuthGate: () => ({ openGenericGate: jest.fn() }),
}));
const mockSetSession = jest.fn();
jest.mock('../../contexts/SessionAuthContext', () => ({
  useSessionAuth: () => ({ setPasswordlessSession: mockSetSession }),
}));
jest.mock('../../hooks/useAuthFunnelTracking', () => ({
  useAuthFunnelTracking: () => ({ trackAuthGateDismissed: jest.fn() }),
}));
jest.mock('../../hooks/useClientFlags', () => ({
  useClientFlags: () => ({ flags: {} }),
}));

function seedLoginSession(extra: Record<string, string> = {}) {
  sessionStorage.setItem('pendingLoginEmail', 'demo@rendasua-test.com');
  sessionStorage.setItem('pendingLoginMaskedEmail', 'de***@rendasua-test.com');
  sessionStorage.setItem(
    'pendingLoginOtpExpiresAtMs',
    String(Date.now() + 15 * 60 * 1000)
  );
  sessionStorage.setItem('pendingLoginOtpChannel', 'email');
  sessionStorage.setItem(
    'pendingLoginAvailableChannels',
    JSON.stringify(['email', 'sms'])
  );
  sessionStorage.setItem('pendingLoginMaskedPhone', '+237 6•• •• •• 00');
  Object.entries(extra).forEach(([k, v]) => sessionStorage.setItem(k, v));
}

function renderPage() {
  return render(
    <ThemeProvider theme={theme}>
      <MemoryRouter initialEntries={['/auth/otp']}>
        <Routes>
          <Route path="/auth/otp" element={<OtpAuthPage />} />
          <Route path="/" element={<div>home</div>} />
          <Route path="/app" element={<div>app</div>} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
}

const digit = (n: number) =>
  screen.getByLabelText('Digit ' + n) as HTMLInputElement;

beforeEach(() => {
  sessionStorage.clear();
  mockPost.mockReset();
  mockSetSession.mockReset();
});

describe('OtpAuthPage', () => {
  it('shows the masked destination in bold and the expiry countdown under the boxes', () => {
    seedLoginSession();
    renderPage();
    expect(screen.getByRole('heading', { name: 'Enter verification code' })).toBeTruthy();
    const dest = screen.getByText('de***@rendasua-test.com');
    expect(dest.tagName).toBe('SPAN');
    expect(screen.getByText(/We sent a 4-digit code to/)).toBeTruthy();
    const timer = screen.getByRole('timer');
    expect(timer.textContent).toMatch(/^Expires in 1[45]:\d\d$/);
    // The countdown sits after the code boxes.
    expect(
      digit(4).compareDocumentPosition(timer) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('renders the four code boxes with sharp (square) corners', () => {
    seedLoginSession();
    renderPage();
    const cssRules = (): string[] =>
      Array.from(document.styleSheets).flatMap((sheet) =>
        Array.from(sheet.cssRules).map((rule) => rule.cssText)
      );
    for (let i = 1; i <= 4; i++) {
      const root = digit(i).closest('.MuiOutlinedInput-root') as HTMLElement;
      expect(root).toBeTruthy();
      const rootClasses = Array.from(root.classList);
      // The square override must be !important so it wins over the input root's own radius.
      const rootRadii = cssRules().filter(
        (r) =>
          rootClasses.some((c) => r.includes('.' + c)) &&
          /border-radius/.test(r) &&
          !r.includes('notchedOutline')
      );
      expect(rootRadii.some((r) => /border-radius:\s*0(px)? !important/.test(r))).toBe(true);
      const outline = root.querySelector('.MuiOutlinedInput-notchedOutline') as HTMLElement;
      const outlineClasses = Array.from(outline.classList);
      const outlineRadii = cssRules().filter(
        (r) =>
          r.includes('notchedOutline') &&
          (outlineClasses.some((c) => r.includes('.' + c)) ||
            rootClasses.some((c) => r.includes('.' + c))) &&
          /border-radius/.test(r)
      );
      expect(outlineRadii.some((r) => /border-radius:\s*0(px)? !important/.test(r))).toBe(true);
    }
  });

  it('keeps Verify disabled until all four digits are entered, then auto-verifies once', async () => {
    seedLoginSession();
    mockPost.mockResolvedValue({ data: { access_token: 'a', token_type: 'Bearer', expires_in: 1 } });
    renderPage();
    const verify = screen.getByRole('button', { name: 'Verify' }) as HTMLButtonElement;
    expect(verify.disabled).toBe(true);
    fireEvent.change(digit(1), { target: { value: '1' } });
    fireEvent.change(digit(2), { target: { value: '2' } });
    fireEvent.change(digit(3), { target: { value: '3' } });
    expect(verify.disabled).toBe(true);
    await act(async () => {
      fireEvent.change(digit(4), { target: { value: '4' } });
    });
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0][0]).toBe('/auth/login/verify-otp');
    expect(mockPost.mock.calls[0][1]).toMatchObject({ otp: '1234' });
    await waitFor(() => expect(screen.getByText('app')).toBeTruthy());
  });

  it('fills all boxes when the whole code is pasted', async () => {
    seedLoginSession();
    // Keep verification pending so the filled boxes stay on screen.
    mockPost.mockReturnValue(new Promise(() => undefined));
    renderPage();
    await act(async () => {
      fireEvent.paste(digit(1), {
        clipboardData: { getData: () => '4 8-2 1' },
      });
    });
    expect([1, 2, 3, 4].map((n) => digit(n).value).join('')).toBe('4821');
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0][1]).toMatchObject({ otp: '4821' });
  });

  it('clears the code and shows the error when the code is wrong', async () => {
    seedLoginSession();
    mockPost.mockRejectedValue({
      response: { status: 400, data: { message: 'Invalid code' } },
    });
    renderPage();
    await act(async () => {
      fireEvent.change(digit(1), { target: { value: '9999' } });
    });
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect([1, 2, 3, 4].map((n) => digit(n).value).join('')).toBe('');
  });

  it('moves back and clears the previous box on Backspace', () => {
    seedLoginSession();
    renderPage();
    fireEvent.change(digit(1), { target: { value: '1' } });
    fireEvent.change(digit(2), { target: { value: '2' } });
    fireEvent.keyDown(digit(3), { key: 'Backspace' });
    expect(digit(2).value).toBe('');
    expect(digit(1).value).toBe('1');
  });

  it('offers resend, switching to phone, and changing contact, and switches channel on request', async () => {
    seedLoginSession();
    mockPost.mockResolvedValue({
      data: { channel: 'sms', availableChannels: ['email', 'sms'] },
    });
    renderPage();
    expect(screen.getByRole('button', { name: 'Resend code' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Use a different email or phone' })
    ).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send code to phone instead' }));
    });
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0][0]).toBe('/auth/login/start-otp');
    expect(mockPost.mock.calls[0][1]).toMatchObject({ channel: 'sms' });
    await waitFor(() =>
      expect(screen.getByText('+237 6•• •• •• 00')).toBeTruthy()
    );
    expect(
      screen.getByRole('button', { name: 'Send code to email instead' })
    ).toBeTruthy();
  });

  it('goes back to the start when choosing a different email or phone', () => {
    seedLoginSession();
    renderPage();
    fireEvent.click(
      screen.getByRole('button', { name: 'Use a different email or phone' })
    );
    expect(screen.getByText('home')).toBeTruthy();
  });

  it('replaces Verify with "Send a new code" once the code has expired', () => {
    seedLoginSession({ pendingLoginOtpExpiresAtMs: String(Date.now() - 1000) });
    renderPage();
    expect(screen.getByRole('timer').textContent).toBe('Code expired');
    expect(screen.queryByRole('button', { name: 'Verify' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeTruthy();
  });
});
