import { cleanup, fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import { BusinessAttentionBlock } from './BusinessHomeBlocks';

function show(count: number, onPress = jest.fn()) {
  return renderWithProviders(
    <ThemeProvider>
      <BusinessAttentionBlock
        item={{ kind: 'catalog', count, rejected: count }}
        track="sell"
        setupStepsLeft={0}
        total={1}
        onPress={onPress}
      />
    </ThemeProvider>
  );
}

describe('Home declined-items card', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('EN: one declined item, with a Fix button that fires onPress', async () => {
    const onPress = jest.fn();
    await show(1, onPress);
    expect(screen.getByText('1 item needs attention')).toBeTruthy();
    expect(screen.getByText('1 declined')).toBeTruthy();
    fireEvent.press(screen.getByText('Fix'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('EN: several declined items', async () => {
    await show(2);
    expect(screen.getByText('2 items need attention')).toBeTruthy();
    expect(screen.getByText('2 declined')).toBeTruthy();
  });

  it('FR: Corriger', async () => {
    await i18n.changeLanguage('fr');
    await show(1);
    expect(screen.getByTestId('home-attention-catalog')).toBeTruthy();
    expect(screen.getByText(/Corriger/)).toBeTruthy();
  });
});
