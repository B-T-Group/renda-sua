import { ThemeProvider } from '@mui/material/styles';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React, { useMemo, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { theme } from '../../../theme/theme';
import { SignupWizardUiProvider } from '../wizard/SignupWizardUiContext';
import { DEFAULT_SIGNUP_VALUES, type SignupFormValues } from '../wizard/types';
import { ContactStep } from './ContactStep';

const translate = (_k: string, d?: string) => (typeof d === 'string' ? d : _k);
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate }),
}));

const mockGet = jest.fn();
const mockClient = { get: (...args: unknown[]) => mockGet(...args) };
jest.mock('../../../hooks/useApiClient', () => ({
  useApiClient: () => mockClient,
}));

jest.mock('../../common/PhoneInput', () => ({
  __esModule: true,
  default: ({
    value,
    onChange,
    helperText,
  }: {
    value?: string;
    onChange?: (value: string | undefined) => void;
    helperText?: string;
  }) => (
    <label>
      Phone number
      <input
        aria-label="Phone number"
        value={value || ''}
        onChange={(e) => onChange?.(e.target.value)}
      />
      <span>{helperText}</span>
    </label>
  ),
}));

const CA_PHONE = '+15145550100';
const CA_PHONE_2 = '+15145550101';

function Harness({ initialPhone = '' }: { initialPhone?: string }) {
  const form = useForm<SignupFormValues>({
    defaultValues: {
      ...DEFAULT_SIGNUP_VALUES,
      country: 'CA',
      contact: { ...DEFAULT_SIGNUP_VALUES.contact, phone: initialPhone },
    },
  });
  const [emailTaken, setEmailTaken] = useState(false);
  const [phoneTaken, setPhoneTaken] = useState(false);
  const [checkingPhone, setCheckingPhone] = useState(false);
  const ui = useMemo(
    () => ({
      countries: [
        {
          code: 'CA',
          name: 'Canada',
          currencyCode: 'CAD',
          signupEnabled: true,
          postalCodeRequired: true,
          verificationFlow: 'national_id',
          supportedPaymentMethods: [],
        },
      ],
      countriesLoading: false,
      postalCodeRequired: true,
      signupCountryCodes: ['CA'],
      onLoginInstead: jest.fn(),
      emailTaken,
      setEmailTaken,
      ownSignupEmail: null,
      phoneTaken,
      setPhoneTaken,
      checkingPhone,
      setCheckingPhone,
    }),
    [checkingPhone, emailTaken, phoneTaken]
  );
  return (
    <ThemeProvider theme={theme}>
      <SignupWizardUiProvider value={ui}>
        <FormProvider {...form}>
          <ContactStep />
        </FormProvider>
      </SignupWizardUiProvider>
    </ThemeProvider>
  );
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await act(async () => {
    await Promise.resolve();
  });
}

function phoneCalls() {
  return mockGet.mock.calls.filter((c) => c[0] === '/auth/phone-availability');
}

describe('ContactStep phone availability', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockGet.mockReset();
    mockGet.mockResolvedValue({ data: { taken: false } });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not call the API for an empty or invalid phone', async () => {
    render(<Harness />);
    await advance(1000);
    expect(phoneCalls()).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '123' } });
    await advance(1000);
    expect(phoneCalls()).toHaveLength(0);
  });

  it('debounces 500ms and shows the taken helper when the number is registered', async () => {
    mockGet.mockResolvedValue({ data: { taken: true } });
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: CA_PHONE } });
    await advance(499);
    expect(phoneCalls()).toHaveLength(0);
    await advance(1);
    expect(phoneCalls()).toHaveLength(1);
    expect(phoneCalls()[0][1]).toEqual(
      expect.objectContaining({ params: { phone_number: CA_PHONE } })
    );
    await advance(0);
    expect(screen.getByText('This phone number is already registered.')).toBeTruthy();
  });

  it('ignores a stale taken response after the number changes', async () => {
    let resolveFirst: (v: { data: { taken: boolean } }) => void = () => undefined;
    mockGet
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce({ data: { taken: false } });
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: CA_PHONE } });
    await advance(500);
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: CA_PHONE_2 } });
    await act(async () => {
      resolveFirst({ data: { taken: true } });
      await Promise.resolve();
    });
    expect(screen.queryByText('This phone number is already registered.')).toBeNull();
    await advance(500);
    expect(phoneCalls()).toHaveLength(2);
    expect(screen.queryByText('This phone number is already registered.')).toBeNull();
  });

  it('fails open when the availability check errors', async () => {
    mockGet.mockRejectedValue(Object.assign(new Error('rate limited'), { status: 429 }));
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: CA_PHONE } });
    await advance(500);
    await advance(0);
    expect(screen.queryByText('This phone number is already registered.')).toBeNull();
  });
});
