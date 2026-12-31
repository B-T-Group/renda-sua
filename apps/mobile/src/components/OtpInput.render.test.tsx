import { Platform } from 'react-native';
import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import i18n from '@/i18n';
import { ThemeProvider } from '../contexts/ThemeContext';
import { OtpInput } from './OtpInput';

function Harness({
  completed,
  error,
}: {
  completed: (v: string) => void;
  error?: string;
}) {
  const [value, setValue] = useState('');
  return (
    <ThemeProvider>
      <I18nextProvider i18n={i18n}>
        <OtpInput
          length={4}
          value={value}
          onChange={setValue}
          onComplete={completed}
          errorMessage={error}
          testID="code"
        />
      </I18nextProvider>
    </ThemeProvider>
  );
}

beforeEach(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('en');
});

it('fills the boxes from one autofill input and completes the code', async () => {
  const completed = jest.fn();
  await render(<Harness completed={completed} />);
  const input = screen.getByLabelText('Verification code, 4 digits');
  expect(input.props.autoComplete).toBe(
    Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'
  );
  expect(input.props.textContentType).toBe('oneTimeCode');
  await fireEvent.changeText(input, '01');
  expect(completed).not.toHaveBeenCalled();
  await fireEvent.changeText(input, '0');
  expect(screen.getByTestId('code').props.value).toBe('0');
  await fireEvent.changeText(input, '01 23');
  expect(completed).toHaveBeenCalledTimes(1);
  expect(completed).toHaveBeenCalledWith('0123');
});

it('shows a French accessible label and the error message', async () => {
  await act(async () => {
    await i18n.changeLanguage('fr');
  });
  await render(
    <Harness completed={jest.fn()} error="Code invalide ou expiré." />
  );
  expect(
    screen.getByLabelText('Code de vérification à 4 chiffres')
  ).toBeTruthy();
  expect(screen.getByText('Code invalide ou expiré.')).toBeTruthy();
});
