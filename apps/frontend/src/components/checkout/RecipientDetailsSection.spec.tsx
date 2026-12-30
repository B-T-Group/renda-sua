import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import RecipientDetailsSection from './RecipientDetailsSection';
import { EMPTY_RECIPIENT_DRAFT } from '../../utils/diasporaCheckout';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));

const mockCreate = jest.fn();
jest.mock('../../hooks/useRecipients', () => {
  const actual = jest.requireActual('../../hooks/useRecipients');
  return {
    ...actual,
    useCreateRecipient: () => ({ mutateAsync: mockCreate, isPending: false }),
  };
});

jest.mock('../../hooks/useSupportedCountries', () => ({
  useSupportedCountries: () => ({ countries: [], supportedIsos: [], loading: false, error: null }),
}));

jest.mock('../dialogs/RecipientPickerDialog', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../common/PhoneInput', () => ({
  __esModule: true,
  default: ({
    value,
    onChange,
    label,
    helperText,
  }: {
    value?: string;
    onChange?: (v: string | undefined) => void;
    label?: string;
    helperText?: string;
  }) => (
    <div>
      <label htmlFor="recipient-phone">{label}</label>
      <input
        id="recipient-phone"
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value)}
      />
      <span>{helperText}</span>
    </div>
  ),
}));

describe('RecipientDetailsSection', () => {
  beforeEach(() => {
    mockCreate.mockReset();
  });

  it('explains that the recipient needs no account', () => {
    render(
      <RecipientDetailsSection
        recipient={EMPTY_RECIPIENT_DRAFT}
        onChange={jest.fn()}
        fulfillmentCountry="GA"
      />
    );

    expect(
      screen.getByText(/no Rendasua account needed/i)
    ).toBeTruthy();
  });

  it('asks the shopper to pick or add a recipient before placing the order', () => {
    render(
      <RecipientDetailsSection
        recipient={EMPTY_RECIPIENT_DRAFT}
        onChange={jest.fn()}
        fulfillmentCountry="GA"
      />
    );

    expect(
      screen.getByText('Select a recipient for this order')
    ).toBeTruthy();
    expect(
      screen.getByText('Required before you can place your order')
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Select saved recipient' })
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add new' })).toBeTruthy();
  });

  it('surfaces a server-side recipient blocker', () => {
    render(
      <RecipientDetailsSection
        recipient={{
          name: 'Awa Ndong',
          phone: '12',
          notifyWhatsapp: false,
        }}
        onChange={jest.fn()}
        fulfillmentCountry="GA"
        errorMessage="The recipient phone number is not a valid number for GA."
      />
    );

    expect(
      screen.getByText(
        'The recipient phone number is not a valid number for GA.'
      )
    ).toBeTruthy();
  });

  it('reports a newly added recipient to the parent', async () => {
    mockCreate.mockResolvedValue({
      id: 'r1',
      name: 'Awa Ndong',
      phone: '+24160000000',
      notify_whatsapp: false,
      address_id: null,
    });
    const onChange = jest.fn();
    render(
      <RecipientDetailsSection
        recipient={EMPTY_RECIPIENT_DRAFT}
        onChange={onChange}
        fulfillmentCountry="GA"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add new' }));
    const nameField = await screen.findByLabelText(/Full Name/i);
    fireEvent.change(nameField, { target: { value: 'Awa Ndong' } });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), {
      target: { value: '+24160000000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        name: 'Awa Ndong',
        phone: '+24160000000',
        notifyWhatsapp: false,
        recipient_id: 'r1',
        address_id: null,
      })
    );
  }, 15_000);

  it('opts the recipient in to WhatsApp updates by default', async () => {
    mockCreate.mockResolvedValue({
      id: 'r1',
      name: 'Awa Ndong',
      phone: '+24160000000',
      notify_whatsapp: true,
      address_id: null,
    });
    const onChange = jest.fn();
    render(
      <RecipientDetailsSection
        recipient={EMPTY_RECIPIENT_DRAFT}
        onChange={onChange}
        fulfillmentCountry="GA"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add new' }));
    const nameField = await screen.findByLabelText(/Full Name/i);
    fireEvent.change(nameField, { target: { value: 'Awa Ndong' } });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), {
      target: { value: '+24160000000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ notify_whatsapp: true })
      )
    );
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        name: 'Awa Ndong',
        phone: '+24160000000',
        notifyWhatsapp: true,
        recipient_id: 'r1',
        address_id: null,
      })
    );
  }, 15_000);
});
