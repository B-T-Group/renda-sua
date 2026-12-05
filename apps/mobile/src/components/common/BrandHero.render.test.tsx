import { Text } from 'react-native';
import { screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { BrandHero } from './BrandHero';

jest.mock('react-native-edge-to-edge', () => ({ SystemBars: () => null }));

describe('BrandHero', () => {
  it('renders its content on the brand blue with forward-leaning bottom corners', async () => {
    await renderWithProviders(
      <ThemeProvider>
        <BrandHero testID="hero">
          <Text>Home</Text>
        </BrandHero>
      </ThemeProvider>
    );
    expect(screen.getByText('Home')).toBeTruthy();
    const style = [screen.getByTestId('hero').props.style]
      .flat(3)
      .reduce((a, b) => ({ ...a, ...(b || {}) }), {} as Record<string, unknown>);
    expect(style.backgroundColor).toBe('#0A4FB5');
    expect(style.borderBottomRightRadius as number).toBeGreaterThan(style.borderBottomLeftRadius as number);
  });
});
