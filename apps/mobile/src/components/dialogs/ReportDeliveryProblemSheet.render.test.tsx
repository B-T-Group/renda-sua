import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import en from '../../i18n/locales/en.json';
import {
  ReportDeliveryProblemButton,
  ReportDeliveryProblemSheet,
} from './ReportDeliveryProblemSheet';
import { agentApi } from '../../services/agentApi';

jest.mock('react-i18next', () => {
  const translations = require('../../i18n/locales/en.json');
  return {
    useTranslation: () => ({
      i18n: { language: 'en' },
      t: (key: string, options?: Record<string, string>) => {
        let value: any = translations;
        for (const part of key.split('.')) value = value?.[part];
        if (typeof value !== 'string') return key;
        return value.replace(/\{\{(\w+)\}\}/g, (_: string, k: string) => String(options?.[k] ?? ''));
      },
    }),
  };
});
jest.mock('../../services/agentApi', () => ({
  agentApi: { failedDeliveries: { getReasons: jest.fn() } },
}));
jest.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      surface: '#fff',
      divider: '#ddd',
      text: { primary: '#111', secondary: '#555' },
      primary: { main: '#00f', contrast: '#fff' },
      error: { main: '#c00' },
    },
    borderRadius: { sm: 4, md: 8 },
  }),
}));
jest.mock('../assistant/launcher/useLauncherSuppressor', () => ({
  useLauncherSuppressor: () => undefined,
}));

const keys = [
  'client_unreachable',
  'client_refused_to_pay',
  'client_refused_to_collect',
  'address_not_found',
  'other',
];
const getReasons = agentApi.failedDeliveries.getReasons as jest.Mock;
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
};

beforeEach(() => {
  jest.clearAllMocks();
  getReasons.mockResolvedValue({
    reasons: keys.map((key) => ({ id: key, reason_key: key, is_active: true })),
  });
});

it('requires a note for Other and submits only after confirmation', async () => {
  const submit = jest.fn().mockResolvedValue({ amount: 5000, currency: 'XAF', status: 'pending' });
  const dismiss = jest.fn();
  const s = await render(
    <ReportDeliveryProblemSheet visible order={order} onDismiss={dismiss} onSubmit={submit} />
  );
  for (const key of keys) {
    expect(await s.findByText((en.agentDeliveryProblem.reasons as any)[key])).toBeTruthy();
  }
  await fireEvent.press(s.getByTestId('delivery-problem-reason-other'));
  await fireEvent.changeText(s.getByTestId('delivery-problem-notes'), '   ');
  await fireEvent.press(s.getByTestId('delivery-problem-continue'));
  expect(s.queryByTestId('delivery-problem-confirmation')).toBeNull();

  await fireEvent.changeText(s.getByTestId('delivery-problem-notes'), '  Gate locked  ');
  await fireEvent.press(s.getByTestId('delivery-problem-continue'));
  expect(s.getByTestId('delivery-problem-confirmation')).toBeTruthy();
  expect(submit).not.toHaveBeenCalled();

  const confirm = s.getByTestId('delivery-problem-confirm');
  // Double tap: the second press must not submit again.
  await act(async () => {
    fireEvent.press(confirm);
    fireEvent.press(confirm);
  });
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledWith('other', 'Gate locked');
  expect(await s.findByText(/Refund of 5,000.*FCFA pending review/)).toBeTruthy();
  await fireEvent.press(s.getByTestId('delivery-problem-done'));
  expect(dismiss).toHaveBeenCalledTimes(1);
});

it('keeps the sheet open and shows an error without claiming reimbursement', async () => {
  const submit = jest.fn().mockRejectedValue(new Error('Order status already changed'));
  const s = await render(
    <ReportDeliveryProblemSheet visible order={order} onDismiss={jest.fn()} onSubmit={submit} />
  );
  await fireEvent.press(await s.findByTestId('delivery-problem-reason-client_unreachable'));
  await fireEvent.press(s.getByTestId('delivery-problem-continue'));
  await fireEvent.press(s.getByTestId('delivery-problem-confirm'));
  expect(await s.findByText('Order status already changed')).toBeTruthy();
  expect(submit).toHaveBeenCalledWith('client_unreachable', undefined);
  expect(s.queryByTestId('delivery-problem-reimbursed')).toBeNull();
});

it('does not load reasons until opened and offers retry after a loading error', async () => {
  const open = jest.fn();
  const s = await render(
    <>
      <ReportDeliveryProblemButton onPress={open} />
      <ReportDeliveryProblemSheet visible={false} order={order} onDismiss={jest.fn()} onSubmit={jest.fn()} />
    </>
  );
  expect(getReasons).not.toHaveBeenCalled();
  await fireEvent.press(s.getByText('Report a problem'));
  expect(open).toHaveBeenCalledTimes(1);
  getReasons.mockRejectedValueOnce(new Error('offline'));
  await s.rerender(
    <ReportDeliveryProblemSheet
      visible
      order={{ ...order, payment_method: 'mobile_money', payment_status: 'paid' }}
      onDismiss={jest.fn()}
      onSubmit={jest.fn()}
    />
  );
  await fireEvent.press(await s.findByText('Try again'));
  expect(await s.findByTestId('delivery-problem-reason-client_unreachable')).toBeTruthy();
  expect(s.queryByTestId('delivery-problem-reason-client_refused_to_pay')).toBeNull();
});
