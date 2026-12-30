import { describe, expect, it } from 'vitest';
import {
  parseDismissedTips,
  selectSellingTips,
  sellingTipsStorageKey,
} from './businessSellingTips';
import type { DashboardAggregates } from '../types/business/dashboard';

const base = {
  itemCount: 3,
  rentalItemCount: 0,
  approvedItemCount: 3,
  hasLogo: false,
  hasOperatingHours: false,
  reelCount: 0,
} as unknown as DashboardAggregates;

const input = (over: Partial<Parameters<typeof selectSellingTips>[0]> = {}) => ({
  aggregates: base,
  mainInterest: 'sell_items',
  websiteUrl: null,
  reelsAvailable: true,
  dismissed: [],
  ...over,
});

describe('selectSellingTips', () => {
  it('offers every tip, in order, to a new seller', () => {
    expect(selectSellingTips(input())).toEqual([
      'whatsapp',
      'qr_poster',
      'variety',
      'clear_photos',
      'reel',
      'profile',
      'respond_orders',
      'website',
    ]);
  });

  it('shows nothing until the aggregates are known', () => {
    expect(selectSellingTips(input({ aggregates: null }))).toEqual([]);
  });

  it('respects the owner turning off tips and reminders', () => {
    expect(
      selectSellingTips(input({ aggregates: { ...base, tipsRemindersEnabled: false } as DashboardAggregates }))
    ).toEqual([]);
  });

  it('hides variety once the catalog has 10 approved items', () => {
    const a = { ...base, approvedItemCount: 10 } as DashboardAggregates;
    expect(selectSellingTips(input({ aggregates: a }))).not.toContain('variety');
  });

  it('counts rental listings for a rent-only business', () => {
    const a = { ...base, approvedItemCount: 0, approvedRentalCount: 12, rentalItemCount: 12 } as DashboardAggregates;
    expect(selectSellingTips(input({ aggregates: a, mainInterest: 'rent_items' }))).not.toContain('variety');
  });

  it('hides the reel tip once a reel exists or when reels are unavailable', () => {
    const a = { ...base, reelCount: 1 } as DashboardAggregates;
    expect(selectSellingTips(input({ aggregates: a }))).not.toContain('reel');
    expect(selectSellingTips(input({ reelsAvailable: false }))).not.toContain('reel');
  });

  it('hides the profile tip only when logo and hours are both set', () => {
    const logoOnly = { ...base, hasLogo: true } as DashboardAggregates;
    expect(selectSellingTips(input({ aggregates: logoOnly }))).toContain('profile');
    const both = { ...base, hasLogo: true, hasOperatingHours: true } as DashboardAggregates;
    expect(selectSellingTips(input({ aggregates: both }))).not.toContain('profile');
  });

  it('hides the website tip once a website is saved', () => {
    expect(selectSellingTips(input({ websiteUrl: 'https://example.com' }))).not.toContain('website');
  });

  it('hides the photos tip when there is no listing yet', () => {
    const a = { ...base, itemCount: 0, approvedItemCount: 0 } as DashboardAggregates;
    expect(selectSellingTips(input({ aggregates: a }))).not.toContain('clear_photos');
  });

  it('removes dismissed tips', () => {
    const tips = selectSellingTips(input({ dismissed: ['whatsapp', 'respond_orders'] }));
    expect(tips).not.toContain('whatsapp');
    expect(tips).not.toContain('respond_orders');
    expect(tips[0]).toBe('qr_poster');
  });
});

describe('dismissed storage', () => {
  it('keys dismissals per business', () => {
    expect(sellingTipsStorageKey('b1')).toBe('business.sellingTips.dismissed.b1');
  });

  it('parses stored ids and ignores bad data', () => {
    expect(parseDismissedTips(JSON.stringify(['qr_poster', 3]))).toEqual(['qr_poster']);
    expect(parseDismissedTips('nope')).toEqual([]);
    expect(parseDismissedTips(null)).toEqual([]);
  });
});
