import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import en from '../../../../public/locales/en.json';
import { theme } from '../../../theme/theme';
import type { BusinessFocus } from '../../../utils/businessFocus';
import { BusinessFocusChoice } from './BusinessFocusChoice';

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en } },
  });
}

const checked = (focus: BusinessFocus) =>
  screen.getByTestId(`business-focus-choice-${focus}`).querySelector('[aria-checked="true"]') != null;

function ui(initial: BusinessFocus | null, onContinue = jest.fn()) {
  return (
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <BusinessFocusChoice initial={initial} saving={false} error={null} onContinue={onContinue} />
      </I18nextProvider>
    </ThemeProvider>
  );
}

describe('BusinessFocusChoice', () => {
  afterEach(() => cleanup());

  it('follows the pre-selection when catalog counts arrive after the first render', () => {
    const { rerender } = render(ui('sell_items'));
    expect(checked('sell_items')).toBe(true);
    rerender(ui('both'));
    expect(checked('both')).toBe(true);
  });

  it('keeps the user pick even if the pre-selection changes later', () => {
    const onContinue = jest.fn();
    const { rerender } = render(ui('sell_items', onContinue));
    fireEvent.click(screen.getByTestId('business-focus-choice-rent_items').querySelector('[role="radio"]') as Element);
    rerender(ui('both', onContinue));
    expect(checked('rent_items')).toBe(true);
    fireEvent.click(screen.getByTestId('business-focus-choice-continue'));
    expect(onContinue).toHaveBeenCalledWith('rent_items');
  });
});
