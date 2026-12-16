import type { ComponentProps } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import en from '../../../../public/locales/en.json';
import fr from '../../../../public/locales/fr.json';
import { theme } from '../../../theme/theme';
import { BusinessGoLiveCard } from './BusinessGoLiveCard';

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: {
      en: { translation: en },
      fr: { translation: fr },
    },
  });
}

function ui(
  overrides: Partial<ComponentProps<typeof BusinessGoLiveCard>> = {}
) {
  const props = {
    visible: true,
    mainInterest: 'sell_items' as const,
    onShare: jest.fn(),
    onDismiss: jest.fn(),
    ...overrides,
  };
  return {
    props,
    node: (
      <ThemeProvider theme={theme}>
        <I18nextProvider i18n={i18n}>
          <BusinessGoLiveCard {...props} />
        </I18nextProvider>
      </ThemeProvider>
    ),
  };
}

describe('BusinessGoLiveCard', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('renders nothing when hidden', () => {
    render(ui({ visible: false }).node);
    expect(screen.queryByTestId('home-go-live-card')).not.toBeInTheDocument();
  });

  it('shows title, short body, and share action', () => {
    render(ui().node);
    expect(screen.getByTestId('home-go-live-card').textContent).toContain('Your store is live');
    expect(screen.getByTestId('home-go-live-card').textContent).toContain('Customers can discover your products and place orders.');
    expect(screen.getByTestId('home-go-live-share').textContent).toContain('Share my store');
  });

  it('uses the rental body when the business rents', () => {
    render(ui({ mainInterest: 'rent_items' }).node);
    expect(screen.getByTestId('home-go-live-card').textContent).toContain('Customers can discover your rentals and request bookings.');
  });

  it('calls onShare and onDismiss', () => {
    const { props, node } = ui();
    render(node);
    fireEvent.click(screen.getByTestId('home-go-live-share'));
    expect(props.onShare).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('home-go-live-dismiss'));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
  });

  it('uses boutique wording in French', async () => {
    await i18n.changeLanguage('fr');
    render(ui().node);
    expect(screen.getByTestId('home-go-live-card').textContent).toContain('Votre boutique est en ligne');
    expect(screen.getByTestId('home-go-live-share').textContent).toContain('Partager ma boutique');
  });
});
