/** Canada checkout: an item's price after tax, under the item line (EN and FR). */
import { cleanup, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import { ItemAfterTaxNote } from './ItemAfterTaxNote';

function ui(parts: { total: number; each: number | null } | null) {
  return (
    <ThemeProvider>
      <ItemAfterTaxNote parts={parts} currency="CAD" />
    </ThemeProvider>
  );
}

describe('ItemAfterTaxNote (EN)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });
  afterEach(cleanup);

  it('shows the item total after tax for a single unit', async () => {
    await renderWithProviders(ui({ total: 12.43, each: null }));
    expect(screen.getByText(/12[.,]43.*after tax$/)).toBeTruthy();
    expect(screen.queryByText(/each/)).toBeNull();
  });

  it('adds the per-unit price when the quantity is more than one', async () => {
    await renderWithProviders(ui({ total: 24.3, each: 12.15 }));
    expect(screen.getByText(/24[.,]30.*after tax.*12[.,]15.*each/)).toBeTruthy();
  });

  it('renders nothing when there is no after-tax price (as before)', async () => {
    await renderWithProviders(ui(null));
    expect(screen.queryByText(/after tax/)).toBeNull();
  });
});

describe('ItemAfterTaxNote (FR)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('fr');
  });
  afterAll(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('says taxes incluses, with the unit price in curly-apostrophe French', async () => {
    await renderWithProviders(ui({ total: 24.3, each: 12.15 }));
    expect(screen.getByText(/24[.,]30.*taxes incluses \(.*12[.,]15.* l’unité\)/)).toBeTruthy();
  });

  it('says taxes incluses for a single unit', async () => {
    await renderWithProviders(ui({ total: 12.43, each: null }));
    expect(screen.getByText(/12[.,]43.*taxes incluses$/)).toBeTruthy();
  });
});
