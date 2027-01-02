import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { CheckoutFulfillmentCards } from './CheckoutFulfillmentCards';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
}));

function Harness({ disabled = false }: { disabled?: boolean }) {
  const [selected, setSelected] = useState('delivery');
  return (
    <CheckoutFulfillmentCards
      disabled={disabled}
      cards={[
        {
          key: 'pickup',
          icon: 'store',
          title: 'Pick it up',
          benefit: 'Collect it at the store',
          price: 'No delivery fee',
          lines: [{ icon: 'place', text: '12 Main Street' }],
          selected: selected === 'pickup',
          onSelect: () => setSelected('pickup'),
        },
        {
          key: 'delivery',
          icon: 'truck',
          title: 'Get it delivered',
          benefit: 'Brought to your door',
          price: 'Fee shown after you add an address',
          lines: [],
          selected: selected === 'delivery',
          onSelect: () => setSelected('delivery'),
        },
      ]}
    />
  );
}

describe('CheckoutFulfillmentCards', () => {
  it('exposes one accessible radio group and changes the selection', () => {
    render(<Harness />);
    expect(
      screen.getByRole('radiogroup', { name: 'Pickup or delivery?' })
    ).toBeTruthy();
    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(radios).toHaveLength(2);
    expect(radios[0].type).toBe('radio');
    expect(radios[0].name).toBe(radios[1].name);
    expect(radios[1].checked).toBe(true);
    const pickup = screen.getByRole('radio', {
      name: /Pick it up.*No delivery fee.*12 Main Street/,
    });
    fireEvent.click(pickup);
    expect(radios[0].checked).toBe(true);
    expect(radios[1].checked).toBe(false);
  });

  it('disables selection while the order is submitting', () => {
    render(<Harness disabled />);
    for (const radio of screen.getAllByRole('radio') as HTMLInputElement[]) {
      expect(radio.disabled).toBe(true);
    }
  });
});
