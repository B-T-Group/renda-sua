/**
 * @jest-environment jsdom
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import MarkDeliveryAsFailedDialog from './MarkDeliveryAsFailedDialog';
import type { OrderData } from '../../hooks/useOrderById';

const mockReasons = jest.fn();
jest.mock('../../hooks/useFailedDeliveries', () => ({
  useFailedDeliveries: () => ({ getFailureReasons: mockReasons }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'fr' },
    t: (key: string, options?: Record<string, string>) => {
      let value: any = require('../../../public/locales/fr.json');
      for (const part of key.split('.')) value = value?.[part];
      if (typeof value !== 'string') return typeof options === 'string' ? options : key;
      return value.replace(/\{\{(\w+)\}\}/g, (_m: string, k: string) => String(options?.[k] ?? ''));
    },
  }),
}));

const keys = [
  'client_unreachable',
  'client_refused_to_pay',
  'client_refused_to_collect',
  'address_not_found',
  'other',
];
const order = {
  id: 'order-1',
  order_number: '1001',
  current_status: 'out_for_delivery',
  assigned_agent_id: 'agent-1',
  payment_method: 'cash_at_delivery',
  payment_status: 'pending',
  currency: 'XAF',
  merchant_cash_amount: 5000,
  merchant_cash_paid_at: '2027-01-01T17:00:00Z',
} as unknown as OrderData;

beforeEach(() => {
  mockReasons.mockReset();
  mockReasons.mockResolvedValue(
    keys.map((key) => ({
      id: key,
      reason_key: key,
      is_active: true,
      reason: key,
      reason_en: key,
      reason_fr: key,
      sort_order: 0,
    }))
  );
});

it('requires an Other note and confirmation, then shows the refund pending review', async () => {
  const submit = jest.fn().mockResolvedValue({ amount: 5000, currency: 'XAF', status: 'pending' });
  const close = jest.fn();
  render(<MarkDeliveryAsFailedDialog open order={order} onClose={close} onConfirm={submit} />);
  fireEvent.click(await screen.findByLabelText('Autre'));
  const next = screen.getByRole('button', { name: 'Continuer' }) as HTMLButtonElement;
  expect(next.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Décrivez le problème (obligatoire)'), {
    target: { value: '  Portail fermé  ' },
  });
  fireEvent.click(next);
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Marquer la livraison comme échouée' }));
  expect(await screen.findByText(/Remboursement de 5.000.*FCFA en attente de vérification/)).toBeTruthy();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledWith('other', 'Portail fermé');
  fireEvent.click(screen.getByRole('button', { name: 'Terminé' }));
  expect(close).toHaveBeenCalledTimes(1);
});

it('shows submission errors without claiming a reimbursement', async () => {
  const submit = jest.fn().mockRejectedValue(new Error('Statut modifié'));
  render(<MarkDeliveryAsFailedDialog open order={order} onClose={jest.fn()} onConfirm={submit} />);
  fireEvent.click(await screen.findByLabelText('Client injoignable'));
  fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
  fireEvent.click(screen.getByRole('button', { name: 'Marquer la livraison comme échouée' }));
  await waitFor(() => expect(screen.getByText('Statut modifié')).toBeTruthy());
  expect(screen.queryByText(/remboursés sur votre portefeuille/)).toBeNull();
});

it('loads no reasons while closed and hides payment refusal for prepaid orders', async () => {
  const view = render(
    <MarkDeliveryAsFailedDialog open={false} order={order} onClose={jest.fn()} onConfirm={jest.fn()} />
  );
  expect(mockReasons).not.toHaveBeenCalled();
  view.rerender(
    <MarkDeliveryAsFailedDialog
      open
      order={{ ...order, payment_method: 'mobile_money', payment_status: 'paid' } as OrderData}
      onClose={jest.fn()}
      onConfirm={jest.fn()}
    />
  );
  await screen.findByLabelText('Client injoignable');
  expect(screen.queryByLabelText('Le client a refusé de payer')).toBeNull();
});
