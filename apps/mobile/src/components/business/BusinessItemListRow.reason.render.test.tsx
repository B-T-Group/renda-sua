jest.mock('expo-crypto', () => ({ digestStringAsync: jest.fn(), CryptoDigestAlgorithm: {} }));

import { cleanup, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import type { BusinessCatalogItem } from '@/types/business/items';
import { BusinessItemListRow } from './BusinessItemListRow';

const item = (over: Partial<BusinessCatalogItem> = {}): BusinessCatalogItem => ({
  id: 'i1',
  name: 'Wooden ladder',
  price: 25000,
  currency: 'XAF',
  moderation_status: 'rejected',
  is_active: true,
  business_inventories: [],
  ...over,
});

function show(over: Partial<BusinessCatalogItem> = {}) {
  return renderWithProviders(
    <ThemeProvider>
      <BusinessItemListRow item={item(over)} onPress={jest.fn()} onToggleVisible={jest.fn()} />
    </ThemeProvider>
  );
}

describe('BusinessItemListRow declined reason', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('shows why a declined item was turned down', async () => {
    await show({ rejection_reason: 'The photo is too dark to see the item.' });
    expect(screen.getByText('Needs changes')).toBeTruthy();
    expect(screen.getByTestId('item-list-reason-i1')).toBeTruthy();
    expect(screen.getByText('Reason: The photo is too dark to see the item.')).toBeTruthy();
  });

  it('uses the French label with a non-breaking space before the colon', async () => {
    await i18n.changeLanguage('fr');
    await show({ rejection_reason: 'La photo est trop sombre.' });
    expect(screen.getByText('À modifier')).toBeTruthy();
    expect(screen.getByText('Motif\u00a0: La photo est trop sombre.')).toBeTruthy();
  });

  it('shows no reason line when there is none on file', async () => {
    await show({ rejection_reason: null });
    expect(screen.getByText('Needs changes')).toBeTruthy();
    expect(screen.queryByTestId('item-list-reason-i1')).toBeNull();
  });

  it('shows no reason line when the item is not declined', async () => {
    await show({ moderation_status: 'approved', rejection_reason: 'stale text' });
    expect(screen.queryByTestId('item-list-reason-i1')).toBeNull();
  });
});
