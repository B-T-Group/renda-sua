import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import i18n from '../../../../i18n';
import { RestaurantPromptCard } from '../RestaurantPromptCard';

async function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('RestaurantPromptCard', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('renders nothing when hidden', async () => {
    await wrap(<RestaurantPromptCard state="hidden" saving={false} onAccept={jest.fn()} onDismiss={jest.fn()} />);
    expect(screen.queryByTestId('restaurant-prompt')).toBeNull();
  });

  it('asks the owner and lets them choose', async () => {
    const onAccept = jest.fn();
    const onDismiss = jest.fn();
    await wrap(
      <RestaurantPromptCard state="ask" locationName="Bastos" saving={false} onAccept={onAccept} onDismiss={onDismiss} />
    );
    expect(screen.getByText('Show Bastos in Food?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Yes, it’s a restaurant'));
    expect(onAccept).toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Not now'));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('confirms once marked, in French too', async () => {
    await i18n.changeLanguage('fr');
    await wrap(<RestaurantPromptCard state="done" locationName="Bastos" saving={false} onAccept={jest.fn()} onDismiss={jest.fn()} />);
    expect(screen.getByText('Bastos apparaît maintenant dans Repas comme restaurant.')).toBeTruthy();
  });
});
