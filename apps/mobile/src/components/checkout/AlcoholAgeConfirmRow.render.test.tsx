import { cleanup, fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import { AlcoholAgeConfirmRow } from './AlcoholAgeConfirmRow';

function show(checked: boolean, onChange = jest.fn()) {
  return renderWithProviders(
    <ThemeProvider>
      <AlcoholAgeConfirmRow checked={checked} onChange={onChange} />
    </ThemeProvider>
  );
}

describe('AlcoholAgeConfirmRow', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('asks for the legal-drinking-age confirmation and toggles it', async () => {
    const onChange = jest.fn();
    await show(false, onChange);
    expect(screen.getByText('I confirm I’m of legal drinking age')).toBeTruthy();
    fireEvent.press(screen.getByTestId('checkout-alcohol-age-confirm'));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('reads in French', async () => {
    await i18n.changeLanguage('fr');
    await show(true);
    expect(screen.getByText('Je confirme avoir l’âge légal pour consommer de l’alcool')).toBeTruthy();
  });
});
