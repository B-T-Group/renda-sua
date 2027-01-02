import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '../../contexts/ThemeContext';
import { PlaceOrderFulfillmentCards, type FulfillmentCard } from './PlaceOrderFulfillmentCards';

describe('PlaceOrderFulfillmentCards', () => {
  it('exposes accessible radio cards and selects only enabled options', async () => {
    const pickup = jest.fn();
    const delivery = jest.fn();
    const cards: FulfillmentCard[] = [
      {
        key: 'pickup',
        method: 'pickup',
        icon: 'store-marker-outline',
        title: 'Pick it up',
        benefit: 'Collect it at the store',
        price: 'No delivery fee',
        priceIsProminent: true,
        lines: [],
        selected: true,
        onPress: pickup,
      },
      {
        key: 'delivery',
        method: 'delivery',
        icon: 'truck-delivery-outline',
        title: 'Get it delivered',
        benefit: 'Brought to your door',
        price: 'Fee shown after you add an address',
        lines: [],
        selected: false,
        onPress: delivery,
      },
    ];
    const view = await renderWithProviders(
      <ThemeProvider>
        <PlaceOrderFulfillmentCards cards={cards} />
      </ThemeProvider>
    );
    const first = screen.getByTestId('fulfillment-card-pickup');
    const second = screen.getByTestId('fulfillment-card-delivery');
    expect(first.props.accessibilityRole).toBe('radio');
    expect(first.props.accessibilityState).toMatchObject({ checked: true, disabled: false });
    expect(second.props.accessibilityLabel).toContain('Fee shown after you add an address');
    await act(async () => {
      fireEvent.press(second);
    });
    expect(delivery).toHaveBeenCalledTimes(1);

    delivery.mockClear();
    await view.rerender(
      <ThemeProvider>
        <PlaceOrderFulfillmentCards
          cards={[cards[0], { ...cards[1], disabled: true }]}
        />
      </ThemeProvider>
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('fulfillment-card-delivery'));
    });
    expect(delivery).not.toHaveBeenCalled();
  });
});
