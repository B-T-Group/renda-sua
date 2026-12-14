jest.mock('expo-crypto', () => ({ digestStringAsync: jest.fn(), CryptoDigestAlgorithm: {} }));

import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ClosedOrdersSection } from '@/stores/ClosedOrdersSection';
import type { BusinessOrder, OrdersPageResponse } from '@/types/business/orders';
import { OrdersClosedSections } from './OrdersClosedSections';

const order = (id: string) => ({ id, order_number: 'RS-' + id }) as unknown as BusinessOrder;

function pageOf(n: number, hasMore: boolean, from = 1): OrdersPageResponse {
  const orders = Array.from({ length: n }, (_, i) => order(`o${from + i}`));
  return {
    success: true,
    orders,
    has_more: hasMore,
    next_cursor: hasMore ? { created_at: '2026-12-13T10:00:00+00:00', id: orders[n - 1].id } : null,
  };
}

async function setup() {
  const pages: Record<string, jest.Mock> = {
    completed: jest.fn().mockResolvedValueOnce(pageOf(2, true)).mockResolvedValueOnce(pageOf(1, false, 3)),
    cancelled: jest.fn().mockResolvedValue(pageOf(1, false)),
    failed: jest.fn().mockResolvedValue(pageOf(1, false)),
  };
  const sections = {
    completed: new ClosedOrdersSection({ fetchPage: pages.completed }),
    cancelled: new ClosedOrdersSection({ fetchPage: pages.cancelled }),
    failed: new ClosedOrdersSection({ fetchPage: pages.failed }),
  };
  await renderWithProviders(
    <ThemeProvider>
      <OrdersClosedSections
        sections={sections}
        summary={{ active: 4, completed: 120, cancelled: 9, failed: 0 }}
        renderOrder={(o) => <Text>{o.order_number}</Text>}
      />
    </ThemeProvider>
  );
  return { pages, sections };
}

describe('OrdersClosedSections', () => {
  it('shows the counts collapsed, hides empty groups and loads nothing yet', async () => {
    const { pages } = await setup();
    expect(screen.getByText('Completed orders')).toBeTruthy();
    expect(screen.getByText('120')).toBeTruthy();
    expect(screen.getByText('Cancelled orders')).toBeTruthy();
    expect(screen.queryByText('Failed orders')).toBeNull();
    expect(pages.completed).not.toHaveBeenCalled();
    expect(pages.cancelled).not.toHaveBeenCalled();
  });

  it('opening a section fetches its first page, Load more adds the next one', async () => {
    const { pages } = await setup();
    fireEvent.press(screen.getByTestId('orders-section-completed'));
    await waitFor(() => expect(screen.getByText('RS-o1')).toBeTruthy());
    expect(pages.completed).toHaveBeenCalledTimes(1);
    expect(pages.cancelled).not.toHaveBeenCalled();
    expect(screen.getByText('RS-o2')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByText('Load more'));
    });
    await waitFor(() => expect(screen.getByText('RS-o3')).toBeTruthy());
    expect(pages.completed).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Load more')).toBeNull();
  });
});
