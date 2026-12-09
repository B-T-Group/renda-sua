import React from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { SkeletonBone } from '@/components/common/SkeletonBone';
import { useBusinessHomeReveal } from '@/hooks/business/useBusinessHomeReveal';
import { HOME_REVEAL_GRACE_MS } from '@/utils/businessHomeReveal';
import { BusinessHomeSideSkeleton, BusinessHomeTabSkeleton } from './BusinessHomeBlocks';

/** Mirrors how Business Home swaps its skeleton for content. */
function Harness({ blocking, pending }: { blocking: boolean; pending: boolean }) {
  const loading = useBusinessHomeReveal(blocking, pending);
  return (
    <ThemeProvider>
      {loading ? <BusinessHomeTabSkeleton track="sell" testID="home-sell-loading" /> : <Text testID="home-content">Home</Text>}
    </ThemeProvider>
  );
}

describe('Business Home loading state', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('draws the sell and rent skeletons in the shape of their blocks', async () => {
    await render(
      <ThemeProvider>
        <BusinessHomeTabSkeleton track="sell" testID="sell" />
        <BusinessHomeTabSkeleton track="rent" testID="rent" />
        <BusinessHomeSideSkeleton testID="side" />
      </ThemeProvider>
    );
    expect(screen.getByTestId('sell')).toBeTruthy();
    expect(screen.getByTestId('rent')).toBeTruthy();
    expect(screen.getByTestId('side')).toBeTruthy();
    expect(screen.getByTestId('sell').props.accessibilityRole).toBe('progressbar');
  });

  it('shows the skeleton until the core data and the banner inputs are all known', async () => {
    const { rerender } = await render(<Harness blocking pending />);
    expect(screen.getByTestId('home-sell-loading')).toBeTruthy();

    // Core data arrived but the to-do items / AI cards / draft are still unknown:
    // keep the skeleton so their banners do not pop in afterwards.
    await rerender(<Harness blocking={false} pending />);
    expect(screen.getByTestId('home-sell-loading')).toBeTruthy();
    expect(screen.queryByTestId('home-content')).toBeNull();

    await rerender(<Harness blocking={false} pending={false} />);
    expect(screen.getByTestId('home-content')).toBeTruthy();
    expect(screen.queryByTestId('home-sell-loading')).toBeNull();
  });

  it('keeps the content on screen when a refresh starts (skeleton is for the first load)', async () => {
    const { rerender } = await render(<Harness blocking pending={false} />);
    await rerender(<Harness blocking={false} pending={false} />);
    expect(screen.getByTestId('home-content')).toBeTruthy();

    await rerender(<Harness blocking pending />);
    expect(screen.getByTestId('home-content')).toBeTruthy();
    expect(screen.queryByTestId('home-sell-loading')).toBeNull();
  });

  it('shows cached Home straight away, without a skeleton', async () => {
    await render(<Harness blocking={false} pending />);
    expect(screen.getByTestId('home-content')).toBeTruthy();
  });

  it('stops waiting for a slow secondary request after the grace period', async () => {
    jest.useFakeTimers();
    const { rerender } = await render(<Harness blocking pending />);
    await rerender(<Harness blocking={false} pending />);
    expect(screen.getByTestId('home-sell-loading')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(HOME_REVEAL_GRACE_MS + 50);
    });
    expect(screen.getByTestId('home-content')).toBeTruthy();
  });

  it('keeps bones still when Reduce Motion is on', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(
      <ThemeProvider>
        <View>
          <SkeletonBone testID="bone" height={10} />
        </View>
      </ThemeProvider>
    );
    await act(async () => {
      await Promise.resolve();
    });
    const style = Array.isArray(screen.getByTestId('bone').props.style)
      ? Object.assign({}, ...screen.getByTestId('bone').props.style.flat(Infinity).filter(Boolean))
      : screen.getByTestId('bone').props.style;
    expect(style.opacity).toBe(0.7);
  });
});
