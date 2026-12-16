import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { useState } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import { theme } from '../../theme/theme';
import { ProductTitleField } from './ProductTitleField';

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en }, fr: { translation: fr } },
  });
}

function Harness({ initial, saved }: { initial: string; saved?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <ProductTitleField label="Name" value={value} savedValue={saved} onChange={setValue} />
      </I18nextProvider>
    </ThemeProvider>
  );
}

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('en');
});

describe('ProductTitleField', () => {
  it('limits typing to 80 characters through maxLength', () => {
    render(<Harness initial="" />);
    expect((screen.getByTestId('product-title-input') as HTMLInputElement).maxLength).toBe(80);
  });

  it('shows nothing for a short title', () => {
    render(<Harness initial="Red sneakers" />);
    expect(screen.queryByTestId('product-title-note')).toBeNull();
  });

  it('shows a counter near the limit', () => {
    render(<Harness initial={'a'.repeat(72)} />);
    expect(screen.getByTestId('product-title-note').textContent).toBe('72/80');
  });

  it('flags an edited title over the limit (EN)', () => {
    render(<Harness initial={'a'.repeat(70)} />);
    fireEvent.change(screen.getByTestId('product-title-input'), { target: { value: 'a'.repeat(85) } });
    expect(screen.getByTestId('product-title-note').textContent).toBe(
      'Too long: 85/80. Shorten the title to 80 characters or fewer.'
    );
  });

  it('flags an edited title over the limit (FR)', async () => {
    await i18n.changeLanguage('fr');
    render(<Harness initial={'a'.repeat(85)} />);
    expect(screen.getByTestId('product-title-note').textContent).toBe(
      'Titre trop long\u00a0: 85/80. Raccourcissez-le à 80 caractères ou moins.'
    );
  });

  it('only hints, and does not flag an error, for a saved long title', () => {
    const legacy = 'L'.repeat(91);
    render(<Harness initial={legacy} saved={legacy} />);
    expect(screen.getByTestId('product-title-note').textContent).toContain('91 characters');
    expect(screen.getByTestId('product-title-input').getAttribute('aria-invalid')).not.toBe('true');
  });
});
