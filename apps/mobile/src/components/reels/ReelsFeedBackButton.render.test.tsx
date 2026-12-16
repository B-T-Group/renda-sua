import { act, cleanup, fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import { ReelsFeedBackButton } from './ReelsFeedBackButton';
import {
  REELS_FEED_CHROME_ROW_HEIGHT,
  REELS_FEED_CHROME_TOP,
} from './reelsFeedChrome';

async function renderBack(topInset = 59) {
  const onPress = jest.fn();
  await renderWithProviders(
    <ThemeProvider>
      <ReelsFeedBackButton onPress={onPress} topInset={topInset} />
    </ThemeProvider>
  );
  return { onPress };
}

describe('ReelsFeedBackButton', () => {
  afterEach(async () => {
    await act(async () => undefined);
    cleanup();
  });

  it('sits top-left under the safe-area inset with a 44pt target', async () => {
    await i18n.changeLanguage('en');
    await renderBack(59);
    // Paper puts the caller's style on the outer container, not the testID node.
    let node = screen.getByTestId('reels-feed-back');
    let flat: Record<string, unknown> = {};
    while (node) {
      flat = (StyleSheet.flatten(node.props.style) ?? {}) as Record<string, unknown>;
      if (flat.position === 'absolute') break;
      node = node.parent as typeof node;
    }
    expect(flat.top).toBe(59 + REELS_FEED_CHROME_TOP);
    expect(flat.left).toBe(4);
    expect(flat.position).toBe('absolute');
    expect(REELS_FEED_CHROME_ROW_HEIGHT).toBe(44);
    expect(screen.getByLabelText('Back')).toBeTruthy();
  });

  it('calls onPress when tapped', async () => {
    await i18n.changeLanguage('en');
    const { onPress } = await renderBack();
    fireEvent.press(screen.getByTestId('reels-feed-back'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('uses the French "Retour" accessibility label', async () => {
    await i18n.changeLanguage('fr');
    await renderBack();
    expect(screen.getByLabelText('Retour')).toBeTruthy();
  });
});
