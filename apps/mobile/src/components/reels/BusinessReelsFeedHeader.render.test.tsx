import type { ComponentProps } from 'react';
import { act, cleanup, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import { BusinessReelsFeedHeader } from './BusinessReelsFeedHeader';
import {
  REELS_FEED_CHROME_ROW_HEIGHT,
  REELS_FEED_CHROME_TOP,
  REELS_FEED_MUTE_TOP_WHEN_HEADER,
} from './reelsFeedChrome';

const PRIMARY = '#0A4FB5';

async function renderHeader(
  overrides: Partial<ComponentProps<typeof BusinessReelsFeedHeader>> = {}
) {
  const props = {
    showBack: true,
    onBack: jest.fn(),
    onMyReels: jest.fn(),
    onAddReel: jest.fn(),
    topInset: 47,
    primaryColor: PRIMARY,
    ...overrides,
  };
  await renderWithProviders(
    <ThemeProvider>
      <BusinessReelsFeedHeader {...props} />
    </ThemeProvider>
  );
  return props;
}

describe('BusinessReelsFeedHeader', () => {
  afterEach(async () => {
    await act(async () => undefined);
    cleanup();
  });

  it('places the back button beside a flex:1 My reels bar under the safe-area inset', async () => {
    await i18n.changeLanguage('en');
    const props = await renderHeader();

    const header = screen.getByTestId('business-reels-feed-header');
    const bar = screen.getByTestId('business-reels-feed-bar');
    const back = screen.getByTestId('business-reels-feed-back');

    expect(header.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          flexDirection: 'row',
          alignItems: 'center',
        }),
        expect.objectContaining({ top: props.topInset + REELS_FEED_CHROME_TOP }),
      ])
    );
    expect(bar.props.style).toEqual(
      expect.objectContaining({
        flex: 1,
        minWidth: 0,
        minHeight: REELS_FEED_CHROME_ROW_HEIGHT,
        flexDirection: 'row',
      })
    );
    expect(REELS_FEED_CHROME_ROW_HEIGHT).toBe(44);
    expect(REELS_FEED_MUTE_TOP_WHEN_HEADER).toBeGreaterThan(
      REELS_FEED_CHROME_TOP + REELS_FEED_CHROME_ROW_HEIGHT
    );

    expect(back).toBeTruthy();
    expect(screen.getByLabelText('Back')).toBeTruthy();
    expect(screen.getByText('My reels')).toBeTruthy();
    expect(screen.getByText('Add reel')).toBeTruthy();
  });

  it('hides the back button when showBack is false and keeps the bar full width', async () => {
    await i18n.changeLanguage('en');
    await renderHeader({ showBack: false });
    expect(screen.queryByTestId('business-reels-feed-back')).toBeNull();
    expect(screen.getByTestId('business-reels-feed-bar').props.style).toEqual(
      expect.objectContaining({ flex: 1 })
    );
  });

  it('renders French labels', async () => {
    await i18n.changeLanguage('fr');
    await renderHeader();
    expect(screen.getByLabelText('Retour')).toBeTruthy();
    expect(screen.getByText('Mes reels')).toBeTruthy();
    expect(screen.getByText('Ajouter un reel')).toBeTruthy();
    expect(screen.getByTestId('business-reels-feed-bar').props.style).toEqual(
      expect.objectContaining({ flex: 1, minWidth: 0 })
    );
  });
});
