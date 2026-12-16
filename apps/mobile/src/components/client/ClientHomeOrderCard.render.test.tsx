/**
 * Client Home "In progress" card: a small table chip next to the status pill
 * when the eat-in order has a table, nothing otherwise.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { PaperProvider } from 'react-native-paper';
import i18n from '@/i18n';
import { paperTheme } from '@/theme/paperTheme';
import { ThemeProvider } from '../../contexts/ThemeContext';
import type { ClientHomeOrderCardModel } from '../../utils/buildClientHomeOrderCardModel';
import { ClientHomeOrderCard } from './ClientHomeOrderCard';

const model = {
  orderId: 'o1',
  orderNumber: '11403387',
  status: 'ready_for_pickup',
  businessName: 'Demo CA Business',
  heroImageUrl: null,
  itemLabel: 'Beef Baciole',
  extraItemCount: 0,
  titleKey: 'client.orderJourney.readyEatIn.title',
  titleDefault: 'Your food is ready',
  subtitleKey: 'x',
  subtitleDefault: 'Tap Complete order once you’ve been served.',
  ctaKey: 'y',
  ctaDefault: 'Complete order',
  urgency: 'primary',
  primaryActionId: 'complete',
  interpolation: {},
} as unknown as ClientHomeOrderCardModel;

function show(tableOrder?: Record<string, unknown> | null) {
  return render(
    <ThemeProvider>
      <PaperProvider theme={paperTheme}>
        <I18nextProvider i18n={i18n}>
          <ClientHomeOrderCard
            model={model}
            width={390}
            onPressCard={() => undefined}
            onPressCta={() => undefined}
            tableOrder={tableOrder as never}
          />
        </I18nextProvider>
      </PaperProvider>
    </ThemeProvider>
  );
}

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

it('shows the table chip next to the status when the eat-in order has a table', async () => {
  const screen = await show({ eat_in: true, table_label: 'T4' });
  expect(screen.getByText('Your food is ready')).toBeTruthy();
  expect(screen.getByText('Table T4')).toBeTruthy();
});

it('says Table 5 for a bare number, and does not double the word', async () => {
  const screen = await show({ eat_in: true, table_label: '5' });
  expect(screen.getByText('Table 5')).toBeTruthy();
});

it('shows the chip in French', async () => {
  await i18n.changeLanguage('fr');
  const screen = await show({ eat_in: true, table_label: 'T4' });
  expect(screen.getByText('Table T4')).toBeTruthy();
});

it('shows nothing when the eat-in order has no table yet', async () => {
  const screen = await show({ eat_in: true, table_label: null });
  expect(screen.queryByText(/^Table /)).toBeNull();
});

it('shows nothing for a pickup order, even with a label', async () => {
  const screen = await show({ eat_in: false, table_label: 'T4' });
  expect(screen.queryByText(/^Table /)).toBeNull();
});

it('shows nothing when no order is passed', async () => {
  const screen = await show();
  expect(screen.queryByText(/^Table /)).toBeNull();
});
