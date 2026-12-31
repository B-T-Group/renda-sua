import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import AuthGateCodeStep from './AuthGateCodeStep';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_k: string, d?: string, o?: Record<string, unknown>) =>
      String(d ?? _k).replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o?.[k] ?? '')),
  }),
}));
jest.mock('../../config/authConfig', () => ({ getAuthOtpCodeLength: () => 4 }));

const baseFlow = {
  flowId: 'f1',
  channel: 'sms' as const,
  maskedPhone: '+237 6•• •• •• 22',
  codeExpiresAtMs: Date.now() + 5 * 60_000,
  resendAvailableAtMs: Date.now() + 60_000,
};

function typeCode(code: string) {
  fireEvent.change(screen.getByLabelText('Verification code, 4 digits'), { target: { value: code } });
}

describe('AuthGateCodeStep', () => {
  it('verifies a wrong code once, then clears the boxes and keeps the error', async () => {
    const onVerify = jest.fn().mockResolvedValue(false);
    const { rerender } = render(
      <AuthGateCodeStep
        flow={baseFlow}
        busy={false}
        error={null}
        onClearError={jest.fn()}
        onBack={jest.fn()}
        onResend={jest.fn()}
        onVerify={onVerify}
      />
    );
    await act(async () => typeCode('1234'));
    // The parent toggles busy while verifying; that must not re-submit.
    rerender(
      <AuthGateCodeStep flow={baseFlow} busy error={null} onClearError={jest.fn()} onBack={jest.fn()} onResend={jest.fn()} onVerify={onVerify} />
    );
    rerender(
      <AuthGateCodeStep flow={baseFlow} busy={false} error="That code isn’t right. Please try again." onClearError={jest.fn()} onBack={jest.fn()} onResend={jest.fn()} onVerify={onVerify} />
    );
    expect(onVerify).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText('Verification code, 4 digits') as HTMLInputElement).value).toBe('');
    expect(screen.getByText('That code isn’t right. Please try again.')).toBeTruthy();
  });

  it('shows "Send a new code" when the code has expired', () => {
    const onResend = jest.fn();
    render(
      <AuthGateCodeStep
        flow={{ ...baseFlow, codeExpiresAtMs: Date.now() - 1000, resendAvailableAtMs: Date.now() + 60_000 }}
        busy={false}
        error={null}
        onClearError={jest.fn()}
        onBack={jest.fn()}
        onResend={onResend}
        onVerify={jest.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(onResend).toHaveBeenCalled();
  });
});
