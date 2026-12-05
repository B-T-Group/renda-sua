import { render, screen } from '@testing-library/react';
import React from 'react';
import { Money } from './Money';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: 'fr' } }),
}));

describe('Money', () => {
  it('reads as one plain FCFA label with the unit after the amount', () => {
    render(<Money amount={12000} currency="XAF" data-testid="m" />);
    expect(screen.getByTestId('m').textContent).toBe('12\u00A0000\u00A0FCFA');
  });

  it('keeps the words around a templated price', () => {
    render(<Money amount={1500} currency="XAF" template={'From \u2063MONEY\u2063'} data-testid="m" />);
    expect(screen.getByTestId('m').textContent).toBe('From 1\u00A0500\u00A0FCFA');
  });
});
