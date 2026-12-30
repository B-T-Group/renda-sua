import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOME_STATS_RANGE,
  homeStatsForRange,
  ordersPeriodForRange,
} from './businessHomeStats';
import type { DashboardAggregates } from '../types/business/dashboard';

const full = {
  salesToday: 12,
  ordersToday: 1,
  salesLast7d: 340.5,
  ordersLast7d: 9,
  productViewsToday: 4,
  productViews7d: 86,
  productViewsLast7d: 80,
  totalProductViews: 500,
  totalItemLikes: 20,
  itemLikesToday: 1,
  itemLikesLast7d: 6,
} as unknown as DashboardAggregates;

describe('businessHomeStats', () => {
  it('defaults to the last 7 days', () => {
    expect(DEFAULT_HOME_STATS_RANGE).toBe('7d');
  });

  it('returns the 7-day figures for every stat', () => {
    expect(homeStatsForRange(full, '7d')).toEqual({
      sales: 340.5,
      orders: 9,
      views: 86,
      likes: 6,
      likesAllTime: false,
    });
  });

  it('returns today figures for every stat', () => {
    expect(homeStatsForRange(full, 'today')).toEqual({
      sales: 12,
      orders: 1,
      views: 4,
      likes: 1,
      likesAllTime: false,
    });
  });

  it('falls back honestly on an older backend without range fields', () => {
    const old = {
      salesToday: 12,
      ordersToday: 1,
      productViewsLast7d: 80,
      totalProductViews: 500,
      totalItemLikes: 20,
    } as unknown as DashboardAggregates;
    expect(homeStatsForRange(old, '7d')).toEqual({
      sales: 0,
      orders: 0,
      views: 80,
      likes: 20,
      likesAllTime: true,
    });
    expect(homeStatsForRange(old, 'today')).toMatchObject({ views: 0, likes: 20, likesAllTime: true });
  });

  it('hides likes when the API does not send them', () => {
    const noLikes = { ...full, totalItemLikes: undefined } as unknown as DashboardAggregates;
    expect(homeStatsForRange(noLikes, '7d').likes).toBeNull();
  });

  it('treats missing aggregates and junk numbers as zero', () => {
    expect(homeStatsForRange(null, '7d')).toEqual({
      sales: 0,
      orders: 0,
      views: 0,
      likes: null,
      likesAllTime: false,
    });
    const junk = { ...full, salesLast7d: 'nope' } as unknown as DashboardAggregates;
    expect(homeStatsForRange(junk, '7d').sales).toBe(0);
  });

  it('maps the card range to the Orders screen period', () => {
    expect(ordersPeriodForRange('7d')).toBe('7d');
    expect(ordersPeriodForRange('today')).toBe('today');
  });
});
