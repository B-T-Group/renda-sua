import type { ComponentProps } from 'react';
import { cleanup, fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { BusinessGoLiveCard } from './BusinessGoLiveCard';
import i18n from '@/i18n';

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
      <ThemeProvider>
        <BusinessGoLiveCard {...props} />
      </ThemeProvider>
    ),
  };
}

describe('BusinessGoLiveCard (FR)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('fr');
  });
  afterAll(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('uses boutique wording in French', async () => {
    await renderWithProviders(ui().node);
    expect(screen.getByText('Votre boutique est en ligne')).toBeTruthy();
    expect(screen.getByText('Partager ma boutique')).toBeTruthy();
  });
});

describe('BusinessGoLiveCard (EN)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  it('renders nothing when hidden', async () => {
    await renderWithProviders(ui({ visible: false }).node);
    expect(screen.queryByTestId('home-go-live-card')).toBeNull();
  });

  it('shows title, short body, and share action', async () => {
    await renderWithProviders(ui().node);
    expect(screen.getByText('Your store is live')).toBeTruthy();
    expect(
      screen.getByText('Customers can discover your products and place orders.')
    ).toBeTruthy();
    expect(screen.getByText('Share my store')).toBeTruthy();
    expect(screen.getByTestId('home-go-live-share')).toBeTruthy();
  });

  it('uses the rental body when the business rents', async () => {
    await renderWithProviders(ui({ mainInterest: 'rent_items' }).node);
    expect(
      screen.getByText('Customers can discover your rentals and request bookings.')
    ).toBeTruthy();
  });

  it('calls onShare and onDismiss', async () => {
    const { props, node } = ui();
    await renderWithProviders(node);
    fireEvent.press(screen.getByTestId('home-go-live-share'));
    expect(props.onShare).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByTestId('home-go-live-dismiss'));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
  });
});

