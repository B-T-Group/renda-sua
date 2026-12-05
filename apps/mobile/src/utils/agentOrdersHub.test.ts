import { describe, expect, it } from 'vitest';
import {
  agentOrdersHubIsEmpty,
  buildAgentOrdersHubSections,
  matchesAgentOrderSearch,
  normalizeAgentOrdersFilter,
} from './agentOrdersHub';

const order = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  order_number: `8067${id}`,
  business: { name: 'Boulangerie Soleil' },
  business_location: { name: 'Akwa', address: { address_line_1: '12 Rue Joss', city: 'Douala' } },
  delivery_address: { address_line_1: '24 Mabelle Avenue', city: 'Etobicoke' },
  client: { user: { first_name: 'Amina', last_name: 'Ngono' } },
  ...extra,
});

describe('normalizeAgentOrdersFilter', () => {
  it('keeps known filters and falls back to all', () => {
    expect(normalizeAgentOrdersFilter('available')).toBe('available');
    expect(normalizeAgentOrdersFilter('cancelled')).toBe('all');
    expect(normalizeAgentOrdersFilter(undefined)).toBe('all');
  });
});

describe('matchesAgentOrderSearch', () => {
  it('matches order number with or without #', () => {
    expect(matchesAgentOrderSearch(order('1'), '80671')).toBe(true);
    expect(matchesAgentOrderSearch(order('1'), '#80671')).toBe(true);
  });
  it('matches business, pickup and drop-off address, accent-insensitive', () => {
    expect(matchesAgentOrderSearch(order('1'), 'soleil')).toBe(true);
    expect(matchesAgentOrderSearch(order('1'), 'rue joss')).toBe(true);
    expect(matchesAgentOrderSearch(order('1'), 'mabelle')).toBe(true);
    expect(matchesAgentOrderSearch(order('1', { business: { name: 'Café Été' } }), 'cafe ete')).toBe(true);
  });
  it('does not match unrelated text; empty query matches all', () => {
    expect(matchesAgentOrderSearch(order('1'), 'yaoundé')).toBe(false);
    expect(matchesAgentOrderSearch(order('1'), '   ')).toBe(true);
  });
});

describe('buildAgentOrdersHubSections', () => {
  const base = {
    active: [order('a')],
    available: [order('b'), order('a')],
    completed: [order('c')],
    cancelled: [order('d')],
    query: '',
    showAvailable: true,
  };
  it('all shows every section and never lists an active order as available', () => {
    const s = buildAgentOrdersHubSections({ ...base, filter: 'all' });
    expect(s.active.map((o) => o.id)).toEqual(['a']);
    expect(s.available.map((o) => o.id)).toEqual(['b']);
    expect(s.completed).toHaveLength(1);
    expect(s.cancelled).toHaveLength(1);
  });
  it('each filter narrows to its section; completed includes cancelled', () => {
    expect(buildAgentOrdersHubSections({ ...base, filter: 'active' }).available).toEqual([]);
    const avail = buildAgentOrdersHubSections({ ...base, filter: 'available' });
    expect(avail.active).toEqual([]);
    expect(avail.available).toHaveLength(1);
    const done = buildAgentOrdersHubSections({ ...base, filter: 'completed' });
    expect(done.active).toEqual([]);
    expect(done.completed).toHaveLength(1);
    expect(done.cancelled).toHaveLength(1);
  });
  it('hides available orders for prospecting-only agents', () => {
    expect(buildAgentOrdersHubSections({ ...base, filter: 'all', showAvailable: false }).available).toEqual([]);
  });
  it('search applies across sections', () => {
    const s = buildAgentOrdersHubSections({ ...base, filter: 'all', query: '8067c' });
    expect(s.completed.map((o) => o.id)).toEqual(['c']);
    expect(s.active).toEqual([]);
    expect(agentOrdersHubIsEmpty(buildAgentOrdersHubSections({ ...base, filter: 'all', query: 'zzz' }))).toBe(true);
  });
});
