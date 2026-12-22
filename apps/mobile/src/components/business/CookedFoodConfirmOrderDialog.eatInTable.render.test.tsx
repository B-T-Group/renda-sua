/**
 * Eat-in confirm ("Which table?" first): the table is optional, so with no table
 * picked the primary button confirms without a table instead of being disabled.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { PaperProvider } from 'react-native-paper';
import i18n from '@/i18n';
import { paperTheme } from '@/theme/paperTheme';
import { ThemeProvider } from '@/contexts/ThemeContext';
import type { BusinessOrder } from '@/types/business/orders';
import { CookedFoodConfirmOrderDialog } from '@/components/business/CookedFoodConfirmOrderDialog';
import { locationTablesService } from '@/services/locationTablesService';
import { locationTablesCache } from '@/hooks/business/useLocationTables';

jest.mock('@/services/locationTablesService', () => ({
  locationTablesService: { list: jest.fn(), create: jest.fn() },
}));

const list = locationTablesService.list as jest.Mock;

const order = {
  id: 'order-1',
  order_number: '48258073',
  business_location_id: 'loc-1',
  eat_in: true,
  is_cooked_food_pickup: true,
  fulfillment_method: 'pickup',
  pay_after_merchant_confirm: true,
  order_items: [],
} as unknown as BusinessOrder;

const tables = ['1', '2', '3'].map((name, i) => ({
  id: 'tbl-' + name,
  business_location_id: 'loc-1',
  name,
  zone: null,
  seats: null,
  sort_order: i,
  active_orders: [],
}));

async function renderDialog(onConfirm: jest.Mock) {
  await render(
    <ThemeProvider>
      <PaperProvider theme={paperTheme}>
        <I18nextProvider i18n={i18n}>
          <CookedFoodConfirmOrderDialog
            visible
            order={order}
            onDismiss={jest.fn()}
            onConfirm={onConfirm}
          />
        </I18nextProvider>
      </PaperProvider>
    </ThemeProvider>
  );
  await screen.findByTestId('table-chip-2');
}

const disabled = (testID: string) =>
  screen.getByTestId(testID).props.accessibilityState?.disabled === true;

describe('CookedFoodConfirmOrderDialog eat-in table-first actions', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });
  beforeEach(() => {
    list.mockReset();
    list.mockResolvedValue(tables);
  });
  afterEach(() => {
    cleanup();
    locationTablesCache.clear();
  });

  it('no table picked: primary is enabled and reads "Confirm without a table", and confirms with no table', async () => {
    const onConfirm = jest.fn().mockResolvedValue({ success: true });
    await renderDialog(onConfirm);
    expect(screen.queryByTestId('confirm-without-table')).toBeNull();
    expect(screen.queryByText('Add a table to confirm')).toBeNull();
    const primary = screen.getByTestId('confirm-with-table');
    expect(primary).toHaveTextContent('Confirm without a table');
    expect(disabled('confirm-with-table')).toBe(false);
    fireEvent.press(primary);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm).toHaveBeenCalledWith({ orderId: 'order-1', ready_in_minutes: 30 });
  });

  it('table picked: primary shows the table and confirms with that table', async () => {
    const onConfirm = jest.fn().mockResolvedValue({ success: true });
    await renderDialog(onConfirm);
    fireEvent.press(screen.getByTestId('table-chip-2'));
    const primary = screen.getByTestId('confirm-with-table');
    await waitFor(() => expect(primary).toHaveTextContent('Confirm · Table 2 · 30 min'));
    expect(disabled('confirm-with-table')).toBe(false);
    fireEvent.press(primary);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm).toHaveBeenCalledWith({
      orderId: 'order-1',
      ready_in_minutes: 30,
      table_label: '2',
      table_id: 'tbl-2',
    });
  });

  it('"No table free" stays visible and sends the eat-in-unavailable confirm', async () => {
    const onConfirm = jest.fn().mockResolvedValue({ success: true });
    await renderDialog(onConfirm);
    const decline = screen.getByTestId('confirm-no-table-free');
    expect(decline).toHaveTextContent('No table free');
    expect(disabled('confirm-no-table-free')).toBe(false);
    fireEvent.press(decline);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm).toHaveBeenCalledWith({
      orderId: 'order-1',
      ready_in_minutes: 30,
      eat_in_unavailable: true,
    });
  });

  it('French: primary reads "Confirmer sans table" when no table is picked', async () => {
    await i18n.changeLanguage('fr');
    try {
      await renderDialog(jest.fn().mockResolvedValue({ success: true }));
      expect(screen.getByTestId('confirm-with-table')).toHaveTextContent('Confirmer sans table');
      expect(screen.getByTestId('confirm-no-table-free')).toBeTruthy();
    } finally {
      cleanup();
      await i18n.changeLanguage('en');
    }
  });
});
