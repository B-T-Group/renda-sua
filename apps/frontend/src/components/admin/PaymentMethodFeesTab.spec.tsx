import React, { StrictMode } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import PaymentMethodFeesTab from './PaymentMethodFeesTab';
import {
  bpsToPercent,
  emptyFeeForm,
  feeConfigToForm,
  feeFormToInput,
  validateFeeForm,
  type PaymentMethodFeeConfig,
} from '../../hooks/usePaymentMethodFees';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockApiClient = { get: mockGet, post: mockPost, patch: mockPatch };

jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => mockApiClient,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (key: string, options: Record<string, unknown> = {}) => {
      const copy = jest.requireActual('../../../public/locales/en.json').admin
        .paymentMethodFees as Record<string, string>;
      const value = copy[key.replace('admin.paymentMethodFees.', '')] ?? key;
      return value.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
        String(options[name] ?? '')
      );
    },
  }),
}));

const canada: PaymentMethodFeeConfig = {
  id: 'ca-1',
  countryCode: 'CA',
  provider: 'stripe',
  network: 'DEFAULT',
  currency: 'CAD',
  collectionFeeBearer: 'PLATFORM',
  disbursementFeeBearer: 'MERCHANT',
  collectionFeeRateBps: 290,
  disbursementFeeRateBps: 0,
  collectionFixedFee: 0.3,
  collectionMinFee: null,
  collectionMaxFee: 20,
  disbursementFixedFee: 0,
  disbursementMinFee: null,
  disbursementMaxFee: null,
  isActive: true,
  notes: 'Canada',
  createdAt: '',
  updatedAt: '',
  updatedBy: null,
};

const cameroon: PaymentMethodFeeConfig = {
  ...canada,
  id: 'cm-1',
  countryCode: 'CM',
  provider: 'freemopay',
  currency: 'XAF',
  collectionFeeRateBps: 0,
  collectionFixedFee: 0,
  collectionMaxFee: null,
  isActive: false,
};

const countries = [
  { code: 'CA', name: 'Canada', currency: 'CAD' },
  { code: 'CM', name: 'Cameroon', currency: 'XAF' },
  { code: 'GA', name: 'Gabon', currency: 'XAF' },
];

function choose(
  container: HTMLElement,
  label: string | RegExp,
  option: string
) {
  fireEvent.mouseDown(within(container).getByRole('combobox', { name: label }));
  fireEvent.click(screen.getByRole('option', { name: option }));
}

describe('PaymentMethodFeesTab', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue({
      data: { success: true, configs: [canada, cameroon] },
    });
    mockPost.mockImplementation(async (_url, input) => ({
      data: { success: true, config: { ...canada, ...input, id: 'new-1' } },
    }));
    mockPatch.mockImplementation(async (url: string, input) => {
      const original = url.includes(cameroon.id) ? cameroon : canada;
      return {
        data: { success: true, config: { ...original, ...input } },
      };
    });
  });
  afterEach(cleanup);

  it('converts percentages and supports French decimal commas', () => {
    expect(bpsToPercent(216)).toBe('2.16');
    expect(bpsToPercent(0)).toBe('0');
    const form = {
      ...emptyFeeForm('ga', 'xaf', ' MyPVit '),
      network: '',
      collectionRate: '2,16',
      disbursementRate: '1.5',
      disbursementMaxFee: '100',
    };
    expect(validateFeeForm(form)).toEqual({});
    expect(feeFormToInput(form)).toMatchObject({
      countryCode: 'GA',
      currency: 'XAF',
      provider: 'mypvit',
      network: 'DEFAULT',
      collectionFeeRateBps: 216,
      disbursementFeeRateBps: 150,
      collectionFixedFee: 0,
      collectionMinFee: null,
      disbursementMaxFee: 100,
    });
  });

  it('rejects invalid rates, amounts, bounds, bearers and duplicate keys', () => {
    const form = {
      ...feeConfigToForm(canada),
      collectionRate: '100.01',
      disbursementRate: '1.234',
      collectionFixedFee: '-1',
      collectionMinFee: '30',
      collectionMaxFee: '20',
      disbursementFeeBearer: 'CUSTOMER',
    } as unknown as ReturnType<typeof feeConfigToForm>;
    expect(validateFeeForm(form)).toMatchObject({
      collectionRate: 'errorRate',
      disbursementRate: 'errorRate',
      collectionFixedFee: 'errorAmount',
      collectionMaxFee: 'errorMinMax',
      disbursementFeeBearer: 'errorBearer',
    });
    expect(
      validateFeeForm({ ...feeConfigToForm(canada), id: null }, [canada])
        .provider
    ).toBe('errorDuplicate');
  });

  it('loads once, filters locally and updates active status without refetching', async () => {
    const view = render(
      <StrictMode>
        <PaymentMethodFeesTab countries={countries} />
      </StrictMode>
    );
    await screen.findByRole('table');
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet).toHaveBeenCalledWith('/admin/payment-method-fees');
    expect(screen.getByText(/2\.9%/)).toBeInTheDocument();
    expect(screen.getByText('Maximum: 20 CAD')).toBeInTheDocument();

    choose(view.container, 'Country', 'Cameroon (CM)');
    expect(
      screen.queryByRole('button', { name: /Edit fees for CA/ })
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: /Edit fees for CM/ })
    ).toBeInTheDocument();

    choose(view.container, 'Provider', 'Stripe');
    expect(
      screen.getByText(en.admin.paymentMethodFees.emptyFiltered)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    choose(view.container, 'Status', 'Inactive');
    expect(
      screen.queryByRole('button', { name: /Edit fees for CA/ })
    ).toBeNull();

    fireEvent.click(
      screen.getByRole('switch', { name: /Activate fees for CM/ })
    );
    await screen.findByText(en.admin.paymentMethodFees.activated);
    expect(mockPatch).toHaveBeenCalledWith(
      '/admin/payment-method-fees/cm-1/active',
      { isActive: true }
    );
    expect(
      screen.getByText(en.admin.paymentMethodFees.emptyFiltered)
    ).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('edits independent bearers and clears optional limits', async () => {
    render(<PaymentMethodFeesTab countries={countries} />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Edit fees for CA/ })
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Country')).toBeDisabled();
    const bearerSelects = within(dialog).getAllByRole('combobox', {
      name: 'Who pays this fee?',
    });

    fireEvent.mouseDown(bearerSelects[0]);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Platform',
      'Merchant',
      'Customer',
    ]);
    fireEvent.click(screen.getByRole('option', { name: 'Customer' }));

    fireEvent.mouseDown(bearerSelects[1]);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Platform',
      'Merchant',
    ]);
    fireEvent.click(screen.getByRole('option', { name: 'Platform' }));

    fireEvent.change(within(dialog).getAllByLabelText('Maximum fee (CAD)')[0], {
      target: { value: '' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(mockPatch).toHaveBeenCalledTimes(1);
    const [url, payload] = mockPatch.mock.calls[0];
    expect(url).toBe('/admin/payment-method-fees/ca-1');
    expect(payload).toMatchObject({
      collectionFeeBearer: 'CUSTOMER',
      disbursementFeeBearer: 'PLATFORM',
      collectionFeeRateBps: 290,
      collectionMaxFee: null,
    });
    expect(payload).not.toHaveProperty('countryCode');
    expect(
      screen.getByText(en.admin.paymentMethodFees.updated)
    ).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('validates a new configuration, shows server errors and creates it', async () => {
    render(<PaymentMethodFeesTab countries={countries} />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByTestId('add-payment-fee-button'));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      within(dialog).getByText(en.admin.paymentMethodFees.errorCountry)
    ).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();

    fireEvent.change(
      within(dialog).getByRole('combobox', { name: 'Country' }),
      { target: { value: 'Gabon' } }
    );
    fireEvent.mouseDown(
      within(dialog).getByRole('combobox', { name: 'Country' })
    );
    expect(
      (
        within(dialog).getByRole('combobox', {
          name: 'Country',
        }) as HTMLInputElement
      ).value
    ).toBe('Gabon');
    fireEvent.click(screen.getByRole('option', { name: 'Gabon (GA)' }));
    fireEvent.mouseDown(
      within(dialog).getByRole('combobox', { name: 'Provider' })
    );
    fireEvent.click(screen.getByRole('option', { name: 'MyPVit' }));
    expect(
      (
        within(dialog).getByRole('textbox', {
          name: 'Currency',
        }) as HTMLInputElement
      ).value
    ).toBe('XAF');

    const rates = within(dialog).getAllByRole('textbox', {
      name: 'Percentage fee (%)',
    });
    fireEvent.change(rates[0], { target: { value: '3.5' } });
    fireEvent.change(rates[1], { target: { value: '1' } });

    mockPost.mockRejectedValueOnce({
      response: { data: { message: ['Service unavailable'] } },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await within(dialog).findByText(/Service unavailable/);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByText(en.admin.paymentMethodFees.created);
    expect(mockPost).toHaveBeenLastCalledWith(
      '/admin/payment-method-fees',
      expect.objectContaining({
        countryCode: 'GA',
        provider: 'mypvit',
        network: 'DEFAULT',
        currency: 'XAF',
        collectionFeeRateBps: 350,
        disbursementFeeRateBps: 100,
      })
    );
  });

  it('allows retrying a failed load', async () => {
    mockGet.mockRejectedValueOnce(new Error('Network error'));
    render(<PaymentMethodFeesTab />);
    await screen.findByText(en.admin.paymentMethodFees.loadError);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('table');
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it('provides matching English and French translations', () => {
    expect(Object.keys(fr.admin.paymentMethodFees).sort()).toEqual(
      Object.keys(en.admin.paymentMethodFees).sort()
    );
  });
});
