import { describe, expect, it } from 'vitest';
import type { BusinessLocation } from '../types/business/locations';
import type { LocationAggregate } from '../types/business/locationAggregates';
import {
  buildLocationOverviews,
  emptyLocationAggregate,
  locationChips,
  orderFiltersForLocation,
  shouldOpenDetailDirectly,
  sortLocations,
} from './businessLocationStats';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

const loc = (id: string, name: string, primary = false): BusinessLocation =>
  ({
    id,
    name,
    is_active: true,
    is_primary: primary,
    location_type: 'store',
    address: { address_line_1: 'x', city: 'Douala', state: 'LT', country: 'CM' },
  }) as BusinessLocation;

const stats = (over: Partial<LocationAggregate> = {}): LocationAggregate => ({
  ...emptyLocationAggregate('a'),
  ...over,
});

describe('shouldOpenDetailDirectly', () => {
  it('skips the list only for exactly one location', () => {
    expect(shouldOpenDetailDirectly(0)).toBe(false);
    expect(shouldOpenDetailDirectly(1)).toBe(true);
    expect(shouldOpenDetailDirectly(2)).toBe(false);
  });
});

describe('sortLocations', () => {
  it('puts the primary first, then sorts by name', () => {
    const out = sortLocations([loc('c', 'Zed'), loc('b', 'Akwa'), loc('p', 'Main', true)]);
    expect(out.map((l) => l.id)).toEqual(['p', 'b', 'c']);
  });
});

describe('buildLocationOverviews', () => {
  it('joins stats and wallet by location id and keeps locations without stats', () => {
    const rows = buildLocationOverviews(
      [loc('a', 'Akwa', true), loc('b', 'Bonanjo')],
      [stats({ locationId: 'a', itemCount: 42 })],
      (id) =>
        id === 'a'
          ? { currency: 'XAF', available_balance: 85200, total_balance: 85200 }
          : null
    );
    expect(rows[0].stats?.itemCount).toBe(42);
    expect(rows[0].account?.available_balance).toBe(85200);
    expect(rows[1].location.id).toBe('b');
    expect(rows[1].stats).toBeNull();
    expect(rows[1].account).toBeNull();
  });
});

describe('locationChips', () => {
  const busy = stats({
    openOrderCount: 3,
    lowStockCount: 2,
    pendingRentalRequestCount: 2,
    rentalHandoversToday: 1,
  });
  it('sell focus shows orders and low stock only', () => {
    expect(locationChips(busy, 'sell_items').map((c) => c.kind)).toEqual([
      'openOrders',
      'lowStock',
    ]);
  });
  it('rent focus shows requests and hand-overs only', () => {
    expect(locationChips(busy, 'rent_items').map((c) => c.kind)).toEqual([
      'pendingRequests',
      'handovers',
    ]);
  });
  it('both focus shows everything that needs you', () => {
    expect(locationChips(busy, 'both')).toHaveLength(4);
  });
  it('stays quiet when nothing needs the owner or stats are missing', () => {
    expect(locationChips(stats(), 'both')).toEqual([]);
    expect(locationChips(null, 'both')).toEqual([]);
  });
  it('marks low stock as danger and requests as warning', () => {
    const chips = locationChips(busy, 'both');
    expect(chips.find((c) => c.kind === 'lowStock')?.tone).toBe('danger');
    expect(chips.find((c) => c.kind === 'pendingRequests')?.tone).toBe('warning');
  });
});

describe('orderFiltersForLocation', () => {
  it('adds business_location_id and keeps the base filters', () => {
    expect(
      orderFiltersForLocation('loc-1', { reconciliation_status: 'pending_manual_reconciliation' })
    ).toEqual({
      reconciliation_status: 'pending_manual_reconciliation',
      business_location_id: 'loc-1',
    });
  });
  it('returns the base unchanged (or undefined) without a location', () => {
    expect(orderFiltersForLocation(undefined)).toBeUndefined();
    expect(orderFiltersForLocation(null, {})).toBeUndefined();
    expect(orderFiltersForLocation('   ', {})).toBeUndefined();
    expect(orderFiltersForLocation(undefined, { a: 1 })).toEqual({ a: 1 });
    expect(orderFiltersForLocation(' loc-1 ', { a: 1 })).toEqual({
      a: 1,
      business_location_id: 'loc-1',
    });
  });
});

type Tree = { [key: string]: string | Tree };
const leaves = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [`${prefix}${k}`] : leaves(v, `${prefix}${k}.`)
  );
const NBSP = '\u00a0';

describe('Locations copy', () => {
  const enB = (en as unknown as { business: Tree }).business;
  const frB = (fr as unknown as { business: Tree }).business;
  const enOverview = (enB.locations as Tree).overview as Tree;
  const frOverview = (frB.locations as Tree).overview as Tree;

  it('names the tab Locations in English and Points de vente in French', () => {
    expect((enB.tabs as Tree).locations).toBe('Locations');
    expect((frB.tabs as Tree).locations).toBe('Points de vente');
  });

  it('does not collide with the Rentals tab label in either language', () => {
    expect((frB.tabs as Tree).locations).not.toBe((frB.tabs as Tree).rentals);
    expect((enB.tabs as Tree).locations).not.toBe((enB.tabs as Tree).rentals);
  });

  it('has the same overview keys in English and French', () => {
    expect(leaves(frOverview).sort()).toEqual(leaves(enOverview).sort());
  });

  it('follows the French copy rules', () => {
    const strings = leaves(frOverview).map((k) =>
      k.split('.').reduce<string | Tree>((acc, part) => (acc as Tree)[part], frOverview)
    ) as string[];
    for (const s of strings) {
      expect(s).not.toMatch(/'/);
      expect(s).not.toMatch(/[^\u00a0 ][:?!]/);
      expect(s).not.toMatch(/FCFA/);
    }
    expect((frOverview as Tree).views7d).toBe(`Vues, 7${NBSP}jours`);
  });
});
