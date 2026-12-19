import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import i18n from '../../../i18n';
import {
  BOOST_BAR_MAX_WIDTH,
  BoostBudgetCard,
  BoostDailyBars,
  BoostStatsHero,
  BoostStatsSkeleton,
  BoostStoreViewsCard,
} from './BoostParts';

describe('Boost stats UI (web)', () => {
  afterEach(() => void i18n.changeLanguage('en'));

  it('caps bar width and draws every campaign day when there is one day of data', () => {
    render(
      <BoostDailyBars
        daily={[{ snapshot_date: '2026-12-18', clicks: 6, impressions: 570, reach: 391, link_clicks: 6, store_visits: 0 }]}
        language="en"
        startIso="2026-12-18T12:00:00Z"
        durationDays={3}
      />
    );
    expect(screen.getByTestId('boost-bar-2026-12-19')).toBeInTheDocument();
    expect(screen.getByTestId('boost-bar-2026-12-20')).toBeInTheDocument();
    expect(getComputedStyle(screen.getByTestId('boost-bar-fill-2026-12-18')).maxWidth).toBe(BOOST_BAR_MAX_WIDTH + 'px');
    expect(screen.getByText('Dec 18')).toBeInTheDocument();
  });

  it('switches the chart between clicks, impressions and store views', () => {
    render(
      <BoostDailyBars
        daily={[{ snapshot_date: '2026-12-18', clicks: 6, impressions: 570, reach: 391, link_clicks: 6, store_visits: 0 }]}
        language="en"
        storeViewsDaily={[{ date: '2026-12-18', store_views: 9, store_app_views: 7 }]}
        startIso="2026-12-18T12:00:00Z"
        durationDays={3}
      />
    );
    expect(screen.getByText('6')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('boost-chart-tab-impressions'));
    expect(screen.getByText('570')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('boost-chart-tab-store_views'));
    expect(screen.getByText('9')).toBeInTheDocument();
  });

  it('shows app store views and the total only when there are web views', () => {
    const { rerender } = render(<BoostStoreViewsCard appViews={142} totalViews={142} language="en" />);
    expect(screen.getByText('142')).toBeInTheDocument();
    expect(screen.queryByText(/total on Rendasua/)).not.toBeInTheDocument();
    rerender(<BoostStoreViewsCard appViews={142} totalViews={168} language="en" />);
    expect(screen.getByText(/168 total on Rendasua/)).toBeInTheDocument();
  });

  it('shows budget percent and remaining amount', () => {
    render(
      <BoostBudgetCard spent={3.91} budget={23} remaining={19.09} percent={17} money={(v) => Number(v).toFixed(2) + ' CAD'} language="en" running />
    );
    expect(screen.getByTestId('boost-budget-percent').textContent).toBe('17%');
    expect(screen.getByText('19.09 CAD remaining')).toBeInTheDocument();
  });

  it('shows the hero with a live dot and the skeleton', () => {
    render(<BoostStatsHero stage="live" title="Boost stats" subtitle="Discovery, 3 days" meta="Chez X · Started Dec 18" />);
    expect(screen.getByTestId('boost-live-dot')).toBeInTheDocument();
    render(<BoostStatsSkeleton />);
    expect(screen.getByTestId('boost-stats-skeleton')).toBeInTheDocument();
  });
});
