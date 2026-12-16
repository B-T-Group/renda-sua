import { ThemeProvider } from '@mui/material/styles';
import { cleanup, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import type { Item } from '../../hooks/useItems';
import { theme } from '../../theme/theme';
import BusinessItemListRow from './BusinessItemListRow';

jest.mock('./food/FoodSoldOutToggle', () => ({ __esModule: true, default: () => null }));

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en }, fr: { translation: fr } },
  });
}

const item = (over: Partial<Item> = {}) =>
  ({
    id: 'i1',
    name: 'Wooden ladder',
    price: 25000,
    currency: 'XAF',
    moderation_status: 'rejected',
    is_active: true,
    business_inventories: [],
    item_images: [],
    ...over,
  }) as unknown as Item;

function show(over: Partial<Item> = {}) {
  return render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider theme={theme}>
        <BusinessItemListRow item={item(over)} onOpen={jest.fn()} onToggleVisible={jest.fn()} />
      </ThemeProvider>
    </I18nextProvider>
  );
}

describe('web BusinessItemListRow declined reason', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('shows why a declined item was turned down', () => {
    show({ rejection_reason: 'The photo is too dark to see the item.' });
    expect(screen.getByText('Needs changes')).toBeTruthy();
    expect(screen.getByText('Reason: The photo is too dark to see the item.')).toBeTruthy();
  });

  it('uses the French label with a non-breaking space before the colon', async () => {
    await i18n.changeLanguage('fr');
    show({ rejection_reason: 'La photo est trop sombre.' });
    expect(screen.getByTestId('item-list-reason-i1').textContent).toBe('Motif\u00a0: La photo est trop sombre.');
  });

  it('shows nothing extra without a reason, or when the item is not declined', () => {
    show({ rejection_reason: null });
    expect(screen.queryByTestId('item-list-reason-i1')).toBeNull();
    cleanup();
    show({ moderation_status: 'approved', rejection_reason: 'stale' });
    expect(screen.queryByTestId('item-list-reason-i1')).toBeNull();
  });
});
