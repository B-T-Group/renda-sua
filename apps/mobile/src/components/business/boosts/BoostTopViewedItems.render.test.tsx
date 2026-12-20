import React from 'react';
import { screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import i18n from '../../../i18n';
import { BoostTopViewedItemsCard, visibleTopViewedItems } from './BoostParts';

const wrap = (ui: React.ReactElement) => renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);

const ITEMS = [
  { inventory_item_id: 'inv-1', item_id: 'item-1', name: 'Cahier 200 pages', image_url: 'https://cdn.example/1.webp', views_since_start: 9 },
  { inventory_item_id: 'inv-2', item_id: 'item-2', name: 'Stylo bleu', image_url: null, views_since_start: 1 },
  { inventory_item_id: 'inv-3', item_id: null, name: 'Never viewed', image_url: null, views_since_start: 0 },
];

describe('BoostTopViewedItemsCard (mobile)', () => {
  afterEach(() => void i18n.changeLanguage('en'));

  it('lists ranked items with name, thumbnail or fallback, and singular/plural views', async () => {
    await wrap(<BoostTopViewedItemsCard items={ITEMS} language="en" />);
    expect(screen.getByText('Most viewed items')).toBeTruthy();
    expect(screen.getByText('Cahier 200 pages')).toBeTruthy();
    expect(screen.getByText('Stylo bleu')).toBeTruthy();
    expect(screen.getByText('9 views')).toBeTruthy();
    expect(screen.getByText('1 view')).toBeTruthy();
    expect(screen.queryByText('Never viewed')).toBeNull();
    expect(screen.getByTestId('boost-top-viewed-1')).toBeTruthy();
    expect(screen.getByTestId('boost-top-viewed-2')).toBeTruthy();
    expect(screen.queryByTestId('boost-top-viewed-3')).toBeNull();
    expect(screen.getByTestId('boost-top-viewed-fallback-2')).toBeTruthy();
    expect(screen.queryByTestId('boost-top-viewed-fallback-1')).toBeNull();
  });

  it('shows French title and vue / vues', async () => {
    await i18n.changeLanguage('fr');
    await wrap(<BoostTopViewedItemsCard items={ITEMS} language="fr" />);
    expect(screen.getByText('Articles les plus consultés')).toBeTruthy();
    expect(screen.getByText('9 vues')).toBeTruthy();
    expect(screen.getByText('1 vue')).toBeTruthy();
  });

  it('renders nothing when the list is missing or empty (new boost or older backend)', async () => {
    await wrap(<BoostTopViewedItemsCard items={undefined} language="en" />);
    expect(screen.queryByTestId('boost-top-viewed-items')).toBeNull();
    await wrap(<BoostTopViewedItemsCard items={[]} language="en" />);
    expect(screen.queryByTestId('boost-top-viewed-items')).toBeNull();
    await wrap(<BoostTopViewedItemsCard items={[ITEMS[2]]} language="en" />);
    expect(screen.queryByTestId('boost-top-viewed-items')).toBeNull();
  });

  it('caps the list at 5 items', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ ...ITEMS[0], inventory_item_id: 'inv-' + i }));
    expect(visibleTopViewedItems(many)).toHaveLength(5);
    expect(visibleTopViewedItems(null)).toEqual([]);
  });
});
