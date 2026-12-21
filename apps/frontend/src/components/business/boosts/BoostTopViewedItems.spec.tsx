import { render, screen } from '@testing-library/react';
import React from 'react';
import i18n, { i18nInitPromise } from '../../../i18n';
import en from '../../../../public/locales/en.json';
import fr from '../../../../public/locales/fr.json';

// The test i18n loads translations over HTTP, so add the bundled French strings directly.
i18n.addResourceBundle('fr', 'translation', fr, true, true);
i18n.addResourceBundle('en', 'translation', en, true, true);
const setLang = async (lng: 'en' | 'fr') => {
  await i18n.changeLanguage(lng);
};
import { BoostTopViewedItemsCard, visibleTopViewedItems } from './BoostParts';

const ITEMS = [
  { inventory_item_id: 'inv-1', item_id: 'item-1', name: 'Cahier 200 pages', image_url: 'https://cdn.example/1.webp', views_since_start: 9 },
  { inventory_item_id: 'inv-2', item_id: 'item-2', name: 'Stylo bleu', image_url: null, views_since_start: 1 },
  { inventory_item_id: 'inv-3', item_id: null, name: 'Never viewed', image_url: null, views_since_start: 0 },
];

describe('BoostTopViewedItemsCard (web)', () => {
  beforeAll(async () => {
    await Promise.race([i18nInitPromise, new Promise((r) => setTimeout(r, 2000))]);
  });
  beforeEach(async () => {
    await setLang('en');
  });

  it('lists ranked items with name, thumbnail or fallback, and singular/plural views', () => {
    render(<BoostTopViewedItemsCard items={ITEMS} language="en" />);
    expect(screen.getByText('Most viewed items')).toBeInTheDocument();
    expect(screen.getByText('Cahier 200 pages')).toBeInTheDocument();
    expect(screen.getByText('9 views')).toBeInTheDocument();
    expect(screen.getByText('1 view')).toBeInTheDocument();
    expect(screen.queryByText('Never viewed')).not.toBeInTheDocument();
    expect(screen.getByTestId('boost-top-viewed-2')).toBeInTheDocument();
    expect(screen.queryByTestId('boost-top-viewed-3')).not.toBeInTheDocument();
    expect(screen.getByTestId('boost-top-viewed-fallback-2')).toBeInTheDocument();
    expect(screen.queryByTestId('boost-top-viewed-fallback-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('boost-top-viewed-items').querySelector('img')).toHaveAttribute('src', 'https://cdn.example/1.webp');
  });

  it('shows French title and vue / vues', async () => {
    await setLang('fr');
    render(<BoostTopViewedItemsCard items={ITEMS} language="fr" />);
    expect(screen.getByText('Articles les plus consultés')).toBeInTheDocument();
    expect(screen.getByText('9 vues')).toBeInTheDocument();
    expect(screen.getByText('1 vue')).toBeInTheDocument();
  });

  it('renders nothing when the list is missing or empty (new boost or older backend)', () => {
    const { container, rerender } = render(<BoostTopViewedItemsCard items={undefined} language="en" />);
    expect(container.innerHTML).toBe('');
    rerender(<BoostTopViewedItemsCard items={[]} language="en" />);
    expect(container.innerHTML).toBe('');
    rerender(<BoostTopViewedItemsCard items={[ITEMS[2]]} language="en" />);
    expect(container.innerHTML).toBe('');
  });

  it('caps the list at 5 items', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ ...ITEMS[0], inventory_item_id: 'inv-' + i }));
    expect(visibleTopViewedItems(many)).toHaveLength(5);
    expect(visibleTopViewedItems(null)).toEqual([]);
  });
});
