import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { OrderPhaseBanner } from './OrderPhaseBanner';
import { ClientPayNowAction } from './ClientPayNowAction';
import { OrderData } from '../../hooks/useOrderById';
import { parseMomoAwaitingPaymentParams } from '../../utils/momoAwaitingPaymentNav';

const mockPost = jest.fn();
const mockNavigate = jest.fn();
let mockLanguage: 'en' | 'fr' = 'en';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: mockLanguage },
    t: (key: string, fallback?: any, extra?: any) => {
      const value = key
        .split('.')
        .reduce(
          (o: any, part: string) => o?.[part],
          (globalThis as any).__doorstepLocales?.[mockLanguage]
        );
      const opts = typeof fallback === 'object' ? fallback : extra;
      const base =
        typeof value === 'string'
          ? value
          : typeof fallback === 'string'
          ? fallback
          : key;
      return Object.entries(opts ?? {}).reduce(
        (acc: string, [k, v]) => acc.split('{{' + k + '}}').join(String(v)),
        base
      );
    },
  }),
}));
jest.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
jest.mock('notistack', () => ({
  useSnackbar: () => ({ enqueueSnackbar: jest.fn() }),
}));
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({ post: mockPost, get: jest.fn() }),
}));
jest.mock('../../hooks/useCancellationFee', () => ({
  useCancellationFee: () => ({ getCancellationFee: jest.fn() }),
}));
jest.mock('../common/CountryPhoneNumberInput', () => () => null);

const locale = (lang: string) =>
  JSON.parse(
    readFileSync(
      resolve(__dirname, '../../../public/locales/' + lang + '.json'),
      'utf8'
    )
  );
(globalThis as any).__doorstepLocales = { en: locale('en'), fr: locale('fr') };

const order = (over: Record<string, unknown> = {}) =>
  ({
    id: 'o1',
    order_number: '27088938',
    fulfillment_method: 'delivery',
    current_status: 'picked_up',
    payment_method: 'cash_at_delivery',
    payment_timing: 'pay_at_delivery',
    payment_status: 'pending',
    total_amount: 5950,
    currency: 'XAF',
    client_doorstep_mobile_money_available: true,
    client_payment_phone: '+237650000099',
    business_location: { address: { country: 'CM' } },
    ...over,
  } as unknown as OrderData);

const normalize = (s: string | null | undefined) =>
  (s ?? '').replace(/\s+/g, ' ');
const hasText = (text: string) =>
  screen.queryByText(
    (_content, el) => el?.tagName === 'P' && normalize(el.textContent) === text
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockLanguage = 'en';
});

it('shows English and French Pay on delivery instructions', () => {
  const { rerender } = render(
    <OrderPhaseBanner order={order()} role="client" />
  );
  expect(
    hasText(
      'When they arrive, pay them 5 950 FCFA in cash, or by Mobile Money with the Pay now button.'
    )
  ).toBeTruthy();
  rerender(
    <OrderPhaseBanner
      order={order({ client_doorstep_mobile_money_available: false })}
      role="client"
    />
  );
  expect(
    hasText('When they arrive, pay them 5 950 FCFA in cash.')
  ).toBeTruthy();

  mockLanguage = 'fr';
  rerender(<OrderPhaseBanner order={order()} role="client" />);
  expect(
    hasText(
      'À l’arrivée du livreur, payez-lui 5 950 FCFA en espèces, ou par Mobile Money avec le bouton « Payer maintenant ».'
    )
  ).toBeTruthy();
  rerender(
    <OrderPhaseBanner
      order={order({ client_doorstep_mobile_money_available: false })}
      role="client"
    />
  );
  expect(
    hasText('À l’arrivée du livreur, payez-lui 5 950 FCFA en espèces.')
  ).toBeTruthy();
});

it.each(['agent', 'business'] as const)(
  'does not show client instructions to %s',
  (role) => {
    render(<OrderPhaseBanner order={order()} role={role} />);
    expect(screen.queryByText(/pay them/i)).toBeNull();
  }
);

it('does not use cash instructions for online or legacy orders', () => {
  const { rerender } = render(
    <OrderPhaseBanner
      order={order({
        payment_method: 'mobile_money',
        payment_timing: 'pay_now',
        payment_status: 'paid',
      })}
      role="client"
    />
  );
  expect(screen.queryByText(/pay them/i)).toBeNull();
  rerender(
    <OrderPhaseBanner
      order={order({ payment_method: 'pay_on_delivery' })}
      role="client"
    />
  );
  expect(screen.queryByText(/pay them/i)).toBeNull();
});

it('starts the doorstep Mobile Money request and opens the approval page', async () => {
  mockPost.mockResolvedValue({
    data: {
      success: true,
      result: 'already_pending',
      phone_masked: '+237 6** *** 111',
    },
  });
  render(<ClientPayNowAction order={order()} onRefetch={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Pay now' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalled());
  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(mockPost).toHaveBeenCalledWith(
    '/orders/o1/client-cash-delivery-payment',
    {
      idempotency_key: expect.any(String),
    }
  );
  const to = mockNavigate.mock.calls[0][0];
  expect(parseMomoAwaitingPaymentParams(to.search)).toMatchObject({
    doorstepPayment: true,
    phoneMasked: '+237 6** *** 111',
  });
});

it('shows a cooldown error and keeps the client on the order', async () => {
  mockPost.mockRejectedValue({
    response: { status: 429, data: { code: 'RETRY_RATE_LIMITED' } },
  });
  render(<ClientPayNowAction order={order()} onRefetch={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Pay now' }));
  await waitFor(() =>
    expect(
      screen.getByText(/A payment request was sent recently/i)
    ).toBeInTheDocument()
  );
  expect(mockNavigate).not.toHaveBeenCalled();
});
