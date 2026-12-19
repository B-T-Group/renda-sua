import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import i18n from '../../../i18n';
import {
  BOOST_BAR_MAX_WIDTH,
  BoostBudgetCard,
  BoostDailyBars,
  BoostStatsHero,
  BoostStatsSkeleton,
  BoostStoreViewsCard,
} from './BoostParts';

const wrap = (ui: React.ReactElement) => renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);

const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...[style].flat(Infinity).filter(Boolean)) as Record<string, unknown>;

describe('Boost stats UI (mobile)', () => {
  afterEach(() => void i18n.changeLanguage('en'));

  it('caps bar width and draws every campaign day when there is one day of data', async () => {
    await wrap(
      <BoostDailyBars
        daily={[{ snapshot_date: '2026-12-18', clicks: 6, impressions: 570, reach: 391, link_clicks: 6, store_visits: 0 }]}
        language="en"
        startIso="2026-12-18T12:00:00Z"
        durationDays={3}
      />
    );
    expect(screen.getByTestId('boost-bar-2026-12-18')).toBeTruthy();
    expect(screen.getByTestId('boost-bar-2026-12-19')).toBeTruthy();
    expect(screen.getByTestId('boost-bar-2026-12-20')).toBeTruthy();
    const fill = flat(screen.getByTestId('boost-bar-fill-2026-12-18').props.style);
    expect(fill.maxWidth).toBe(BOOST_BAR_MAX_WIDTH);
    expect(BOOST_BAR_MAX_WIDTH).toBeLessThanOrEqual(36);
    expect(screen.getByText('Dec 18')).toBeTruthy();
  });

  it('switches the chart between clicks, impressions and store views', async () => {
    await wrap(
      <BoostDailyBars
        daily={[{ snapshot_date: '2026-12-18', clicks: 6, impressions: 570, reach: 391, link_clicks: 6, store_visits: 0 }]}
        language="en"
        storeViewsDaily={[{ date: '2026-12-18', store_views: 9, store_app_views: 7 }]}
        startIso="2026-12-18T12:00:00Z"
        durationDays={3}
      />
    );
    expect(screen.getByText('6')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('boost-chart-tab-impressions'));
    expect(screen.getByText('570')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('boost-chart-tab-store_views'));
    expect(screen.getByText('9')).toBeTruthy();
  });

  it('shows app store views and the total only when there are web views', async () => {
    await wrap(<BoostStoreViewsCard appViews={142} totalViews={142} language="en" />);
    expect(screen.getByText('142')).toBeTruthy();
    expect(screen.getByText('Store views in the app')).toBeTruthy();
    expect(screen.queryByText(/total on Rendasua/)).toBeNull();
    await wrap(<BoostStoreViewsCard appViews={142} totalViews={168} language="en" />);
    expect(screen.getByText(/168 total on Rendasua/)).toBeTruthy();
  });

  it('shows French store views copy', async () => {
    await i18n.changeLanguage('fr');
    await wrap(<BoostStoreViewsCard appViews={142} totalViews={168} language="fr" />);
    expect(screen.getByText("Vues de votre boutique dans l’app")).toBeTruthy();
    expect(screen.getByText(/168 au total sur Rendasua/)).toBeTruthy();
  });

  it('shows budget percent and remaining amount', async () => {
    const money = (v: unknown) => Number(v).toFixed(2) + ' CAD';
    await wrap(
      <BoostBudgetCard spent={3.91} budget={23} remaining={19.09} percent={17} money={money} language="en" running />
    );
    expect(screen.getByTestId('boost-budget-percent')).toHaveTextContent('17%');
    expect(screen.getByText('19.09 CAD remaining')).toBeTruthy();
    expect(screen.getByText('Runs until budget is spent')).toBeTruthy();
  });

  it('shows the hero with a live dot while live', async () => {
    await wrap(<BoostStatsHero stage="live" title="Boost stats" subtitle="Discovery, 3 days" meta="Chez X · Started Dec 18" />);
    expect(screen.getByTestId('boost-live-dot')).toBeTruthy();
    expect(screen.getByText('Chez X · Started Dec 18')).toBeTruthy();
  });

  it('renders the stats skeleton', async () => {
    await wrap(<BoostStatsSkeleton />);
    expect(screen.getByTestId('boost-stats-skeleton')).toBeTruthy();
  });
});
