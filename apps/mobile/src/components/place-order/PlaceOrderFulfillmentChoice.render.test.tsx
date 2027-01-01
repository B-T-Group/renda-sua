import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import i18n from '@/i18n';
import { ThemeProvider } from '../../contexts/ThemeContext';
import { PlaceOrderFulfillmentChoice } from './PlaceOrderFulfillmentChoice';
import fr from '../../i18n/locales/fr.json';
import en from '../../i18n/locales/en.json';

describe('PlaceOrderFulfillmentChoice labels', () => {
  const initialLanguage = i18n.language;
  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage(initialLanguage);
    });
  });

  it.each(['fr', 'en'])('shows every label in %s, including unselected cards', async (lang) => {
    await act(async () => {
      await i18n.changeLanguage(lang);
    });
    const dict = lang === 'fr' ? fr : en;
    const onEatInChange = jest.fn();
    await renderWithProviders(
      <ThemeProvider>
        <PlaceOrderFulfillmentChoice
          value="pickup"
          onChange={jest.fn()}
          deliveryHidden={false}
          eatInAvailable
          eatIn={false}
          onEatInChange={onEatInChange}
        />
      </ThemeProvider>
    );
    const eatIn = screen.getByText(dict.orders.eatIn.eatIn);
    expect(eatIn).toBeTruthy();
    expect(screen.getByText(dict.orders.eatIn.takeOut)).toBeTruthy();
    expect(screen.getByText(dict.checkout.progress.delivery)).toBeTruthy();
    await act(async () => {
      fireEvent.press(eatIn);
    });
    expect(onEatInChange).toHaveBeenCalledWith(true);
  });

  it('translates every checkout progress step', () => {
    expect(fr.checkout.progress.buy).toBe('Article');
    expect(fr.checkout.progress.receive).toBe('Retrait ou livraison');
    expect(fr.checkout.progress.review).toBe('Résumé');
    expect(en.checkout.progress.buy).toBe('Item');
    expect(en.checkout.progress.receive).toBe('Pickup or delivery');
    expect(en.checkout.progress.review).toBe('Review');
  });

  it('does not offer dine-in for a non-restaurant', async () => {
    await renderWithProviders(
      <ThemeProvider>
        <PlaceOrderFulfillmentChoice
          value="pickup"
          onChange={jest.fn()}
          deliveryHidden={false}
          eatInAvailable={false}
        />
      </ThemeProvider>
    );
    expect(screen.queryByText(fr.orders.eatIn.eatIn)).toBeNull();
    expect(screen.queryByText(en.orders.eatIn.eatIn)).toBeNull();
  });
});
