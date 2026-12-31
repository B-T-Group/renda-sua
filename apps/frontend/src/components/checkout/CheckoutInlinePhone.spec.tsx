import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { dispatchPhoneNumberRequired, PHONE_NUMBER_REQUIRED_EVENT } from '../../utils/phoneNumberRequiredEvents';
import { parseCheckoutApiError } from '../../hooks/useCheckout';
import CheckoutInlinePhone from './CheckoutInlinePhone';

const mockPost = jest.fn();
let mockLanguage = 'fr';

jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({ post: mockPost }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: mockLanguage },
    t: (_key: string, defaultValue: string) => defaultValue,
  }),
}));

describe('CheckoutInlinePhone', () => {
  beforeEach(() => {
    mockPost.mockReset();
    mockLanguage = 'fr';
  });

  it('saves a Mobile Money number to the profile without an OTP and continues', async () => {
    const linked = { id: 'phone-1', phone_e164: '+237670000000', is_verified: false };
    mockPost.mockResolvedValueOnce({ data: { success: true } });
    mockPost.mockResolvedValueOnce({ data: { data: { phone: linked } } });
    const onSaved = jest.fn();
    render(<CheckoutInlinePhone defaultCountry="CM" onSaved={onSaved} />);

    expect(screen.getByText('Numéro de téléphone Mobile Money')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Enregistrer et continuer' });
    fireEvent.change(screen.getByLabelText('Numéro de téléphone'), { target: { value: '123' } });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Numéro de téléphone'), { target: { value: '670000000' } });
    expect(button).toBeEnabled();
    fireEvent.click(button);

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ e164: '+237670000000', linked }));
    expect(mockPost).toHaveBeenNthCalledWith(1, '/users/me/phone', { phoneNumber: '+237670000000' });
    expect(mockPost).toHaveBeenNthCalledWith(2, '/mobile-payment-phones', {
      countryCode: '237',
      phoneNumber: '670000000',
      setAsDefault: true,
    });
    expect(mockPost).toHaveBeenCalledTimes(2);
  });

  it('does not continue when the profile rejects the number', async () => {
    mockPost.mockRejectedValueOnce({ response: { status: 409 } });
    const onSaved = jest.fn();
    render(<CheckoutInlinePhone defaultCountry="CM" onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Numéro de téléphone'), { target: { value: '670000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer et continuer' }));
    expect(await screen.findByText('Ce numéro de téléphone est déjà utilisé par un autre compte.')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it('continues with the saved profile phone when linking Mobile Money is unavailable', async () => {
    mockLanguage = 'en';
    mockPost.mockResolvedValueOnce({ data: { success: true } });
    mockPost.mockRejectedValueOnce(new Error('unavailable'));
    const onSaved = jest.fn();
    render(<CheckoutInlinePhone defaultCountry="CM" onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '670000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ e164: '+237670000000', linked: null }));
  });

  it('keeps purchase errors inline and leaves withdrawal errors to the withdrawal dialog', () => {
    const global = jest.fn();
    window.addEventListener(PHONE_NUMBER_REQUIRED_EVENT, global);
    const { unmount } = render(<CheckoutInlinePhone defaultCountry="CM" onSaved={jest.fn()} />);
    dispatchPhoneNumberRequired('purchase');
    expect(global).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByLabelText('Numéro de téléphone'));
    dispatchPhoneNumberRequired('withdrawal');
    expect(global).toHaveBeenCalledTimes(1);
    unmount();
    dispatchPhoneNumberRequired('purchase');
    expect(global).toHaveBeenCalledTimes(2);
    window.removeEventListener(PHONE_NUMBER_REQUIRED_EVENT, global);
  });

  it('translates a phone-required checkout error', () => {
    const err = {
      response: {
        data: {
          code: 'PHONE_NUMBER_REQUIRED',
          message: 'Add a phone number to place your order.',
        },
      },
    };
    expect(parseCheckoutApiError(err, () => 'Message localisé')).toBe('Message localisé');
  });
});
