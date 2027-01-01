import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { FoodServiceChoice } from './FoodServiceChoice';
import CheckoutProgressStepper from '../common/CheckoutProgressStepper';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
}));

describe('checkout fulfilment labels', () => {
  it.each(['eat_in', 'take_out', 'delivery'] as const)(
    'shows all labels when %s is selected',
    (value) => {
      render(<FoodServiceChoice value={value} onChange={jest.fn()} showDelivery />);
      expect(screen.getByText('Eat in')).toBeTruthy();
      expect(screen.getByText('Take out')).toBeTruthy();
      expect(screen.getByText('Delivery')).toBeTruthy();
    }
  );

  it('lets the user select an unselected option', () => {
    const onChange = jest.fn();
    render(<FoodServiceChoice value="take_out" onChange={onChange} showDelivery={false} />);
    fireEvent.click(screen.getByText('Eat in'));
    expect(onChange).toHaveBeenCalledWith('eat_in');
  });

  it('names the fulfilment and review steps', () => {
    render(<CheckoutProgressStepper activeStep={1} />);
    expect(screen.getByText('Cart')).toBeTruthy();
    expect(screen.getByText('Pickup or delivery')).toBeTruthy();
    expect(screen.getByText('Review')).toBeTruthy();
  });
});
