import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import AlcoholAgeConfirm from './AlcoholAgeConfirm';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));

describe('AlcoholAgeConfirm', () => {
  it('asks for the legal-drinking-age confirmation and reports the tick', () => {
    const onChange = jest.fn();
    render(<AlcoholAgeConfirm checked={false} onChange={onChange} />);
    const box = screen.getByLabelText('I confirm I’m of legal drinking age');
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(screen.getByText('Your order includes alcohol.')).toBeTruthy();
  });
});
