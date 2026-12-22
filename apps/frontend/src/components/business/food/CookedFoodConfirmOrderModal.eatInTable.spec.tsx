/**
 * Eat-in confirm ("Which table?" first): the table is optional, so with no table
 * picked the primary button confirms without a table instead of being disabled.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CookedFoodConfirmOrderModal from './CookedFoodConfirmOrderModal';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_k: string, fallback: string, vars?: Record<string, unknown>) =>
      vars
        ? fallback.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(vars[k] ?? ''))
        : fallback,
    i18n: { language: 'en' },
  }),
}));

const mockTables = ['1', '2', '3'].map((name, i) => ({
  id: 'tbl-' + name,
  business_location_id: 'loc-1',
  name,
  zone: null,
  seats: null,
  sort_order: i,
  active_orders: [],
}));

jest.mock('../../../hooks/useLocationTables', () => ({
  ...jest.requireActual('../../../hooks/useLocationTables'),
  useLocationTables: () => ({ tables: mockTables, loading: false, error: null, refresh: jest.fn() }),
}));

jest.mock('../../../contexts/UserProfileContext', () => ({
  useOptionalUserProfileContext: () => null,
}));

const order = {
  id: 'order-1',
  order_number: '48258073',
  business_location_id: 'loc-1',
  eat_in: true,
  is_cooked_food_pickup: true,
  fulfillment_method: 'pickup',
  pay_after_merchant_confirm: true,
  order_items: [],
} as unknown as React.ComponentProps<typeof CookedFoodConfirmOrderModal>['order'];

function renderModal(onConfirm: jest.Mock) {
  return render(
    <MemoryRouter>
      <CookedFoodConfirmOrderModal open order={order} onClose={jest.fn()} onConfirm={onConfirm} />
    </MemoryRouter>
  );
}

describe('CookedFoodConfirmOrderModal eat-in table-first actions', () => {
  it('no table picked: primary is enabled, reads "Confirm without a table", confirms with no table', async () => {
    const onConfirm = jest.fn().mockResolvedValue({ success: true });
    renderModal(onConfirm);
    await screen.findByTestId('table-chip-2');
    expect(screen.queryByTestId('confirm-without-table')).toBeNull();
    expect(screen.queryByText('Add a table to confirm')).toBeNull();
    const primary = screen.getByTestId('confirm-with-table');
    expect((primary as HTMLButtonElement).textContent).toContain('Confirm without a table');
    expect(primary).toHaveProperty('disabled', false);
    fireEvent.click(primary);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'order-1', ready_in_minutes: 30 })
    );
    const sent = onConfirm.mock.calls[0][0];
    expect(sent.table_label).toBeUndefined();
    expect(sent.table_id).toBeUndefined();
    expect(sent.eat_in_unavailable).toBeUndefined();
  });

  it('table picked: primary shows the table and confirms with that table', async () => {
    const onConfirm = jest.fn().mockResolvedValue({ success: true });
    renderModal(onConfirm);
    fireEvent.click(await screen.findByTestId('table-chip-2'));
    const primary = screen.getByTestId('confirm-with-table');
    await waitFor(() => expect((primary as HTMLButtonElement).textContent).toContain('Confirm · Table 2 · 30 min'));
    expect(primary).toHaveProperty('disabled', false);
    fireEvent.click(primary);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'order-1',
        ready_in_minutes: 30,
        table_label: '2',
        table_id: 'tbl-2',
      })
    );
  });

  it('"No table free" stays visible and sends the eat-in-unavailable confirm', async () => {
    const onConfirm = jest.fn().mockResolvedValue({ success: true });
    renderModal(onConfirm);
    await screen.findByTestId('table-chip-2');
    const decline = screen.getByTestId('confirm-no-table-free');
    expect((decline as HTMLButtonElement).textContent).toContain('No table free');
    expect(decline).toHaveProperty('disabled', false);
    fireEvent.click(decline);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'order-1', eat_in_unavailable: true })
    );
  });
});
