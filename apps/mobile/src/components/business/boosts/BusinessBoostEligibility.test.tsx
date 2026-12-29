import Module from 'node:module';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoostEligibility } from '../../../utils/boostEligibility';

const state = vi.hoisted(() => ({
  navigate: vi.fn(),
  request: vi.fn(),
}));

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  FlatList: (props: {
    data: unknown[];
    renderItem: (info: { item: unknown }) => React.ReactNode;
    ListHeaderComponent?: React.ReactNode;
    ListEmptyComponent?: React.ReactNode;
  }) =>
    React.createElement(
      'FlatList',
      null,
      props.ListHeaderComponent ?? null,
      props.data.length
        ? props.data.map((item, i) => React.createElement(React.Fragment, { key: i }, props.renderItem({ item })))
        : props.ListEmptyComponent ?? null
    ),
  Pressable: 'Pressable',
  RefreshControl: 'RefreshControl',
  View: 'View',
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
}));
vi.mock('react-native-paper', () => ({ ActivityIndicator: 'ActivityIndicator', Button: 'Button', Text: 'Text' }));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({ default: 'Icon' }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (key: string, fallback?: string, opts?: Record<string, unknown>) => {
      let out = fallback ?? key;
      if (opts) for (const [k, v] of Object.entries(opts)) out = out.split('{{' + k + '}}').join(String(v));
      return out;
    },
  }),
}));
vi.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: state.navigate, goBack: vi.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: undefined }),
  useFocusEffect: () => undefined,
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../../../contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      accent: { main: '#F5B91E', tint: '#FBEFD0', text: '#7A5200' },
      text: { primary: '#000', secondary: '#555' },
      primary: { main: '#00f' },
      pageBackground: '#fff',
      surface: '#fff',
      divider: '#ddd',
    },
    spacing: { sm: 12, md: 16, lg: 24, xl: 32 },
    borderRadius: { lg: 12, button: 8 },
  }),
}));
vi.mock('../../../theme/fonts', () => ({ fontFamily: { display: 'a', semibold: 'b', regular: 'c' } }));
vi.mock('../../../services/apiClient', () => ({ apiRequest: state.request }));
vi.mock('../../../services/businessApi', () => ({ businessApi: { locations: { list: vi.fn() } } }));
vi.mock('./BoostParts', () => ({
  BoostOnBehalfBanner: 'BoostOnBehalfBanner',
  BoostProgress: 'BoostProgress',
  BoostStatusPill: 'BoostStatusPill',
}));

import { clearDashboardDataCache, setDashboardAggregatesCache } from '../../../utils/dashboardDataCache';
import type { DashboardAggregates } from '../../../types/business/dashboard';
import BusinessBoostsScreen from '../../../screens/business/BusinessBoostsScreen';
import { BusinessBoostHomeCard } from './BusinessBoostHomeCard';
import { BoostStoreButton } from './BoostUnavailable';

type Node = {
  props: Record<string, unknown> & { children?: unknown; testID?: string; onPress?: () => void };
  children: Array<Node | string>;
  findAll: (fn: (n: Node) => boolean) => Node[];
};
type Renderer = { root: Node; unmount: () => void };
const tr = Module.createRequire(import.meta.url)('react-test-renderer') as {
  create: (el: React.ReactElement) => Renderer;
  act: (cb: () => void | Promise<void>) => Promise<void>;
};

const few: BoostEligibility = {
  eligible: false, reason: 'not_enough_items', reasons: ['not_enough_items'],
  itemCount: 4, minItemsRequired: 5, country: 'CM', paymentSupported: true,
};
const country: BoostEligibility = {
  eligible: false, reason: 'payment_country_unsupported', reasons: ['payment_country_unsupported'],
  itemCount: 6, minItemsRequired: 5, country: 'TG', paymentSupported: false,
};
const recent: BoostEligibility = {
  eligible: true, reason: null, reasons: [], itemCount: 5, minItemsRequired: 5,
  country: 'CA', paymentSupported: true, lastSaleAt: '2026-12-25T10:00:00.000Z',
  daysSinceLastSale: 2, suggestPromoteNoRecentSales: false,
};
const stale: BoostEligibility = {
  ...recent, lastSaleAt: '2026-12-01T10:00:00.000Z', daysSinceLastSale: 26, suggestPromoteNoRecentSales: true,
};

let current: Renderer | null = null;
let serverEligibility: BoostEligibility = recent;
let serverList: unknown[] = [];

async function mount(el: React.ReactElement) {
  await tr.act(async () => {
    current = tr.create(el);
  });
  await tr.act(async () => {
    await Promise.resolve();
  });
  return current as unknown as Renderer;
}
function byId(id: string): Node | undefined {
  return current?.root.findAll((n) => n.props?.testID === id)[0];
}
function text(): string {
  const walk = (n: Node | string): string =>
    typeof n === 'string' ? n : (n.children ?? []).map(walk).join(' ');
  return current ? walk(current.root) : '';
}
function paths(): string[] {
  return state.request.mock.calls.map((c) => String(c[0]));
}

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  clearDashboardDataCache();
  state.navigate.mockClear();
  state.request.mockReset();
  serverList = [];
  serverEligibility = recent;
  state.request.mockImplementation(async (path: string) => {
    if (path.startsWith('/business-boosts?')) return { success: true, data: serverList, eligibility: serverEligibility };
    if (path.startsWith('/business-boosts/eligibility')) return { success: true, data: serverEligibility };
    if (path.startsWith('/business-boosts/packages')) return { success: true, data: [] };
    throw new Error('Unexpected request ' + path);
  });
});
afterEach(async () => {
  if (current) await tr.act(async () => current?.unmount());
  current = null;
});

describe('mobile boost eligibility', () => {
  it('hides the dashboard card with fewer than 5 items and explains how to unlock boosts', async () => {
    await mount(<BusinessBoostHomeCard eligibility={few} />);
    expect(byId('home-boost-card')).toBeUndefined();
    expect(byId('home-boost-start')).toBeUndefined();
    await tr.act(async () => current?.unmount());

    serverEligibility = few;
    await mount(<BusinessBoostsScreen />);
    expect(byId('boost-unavailable')).toBeDefined();
    expect(text()).toContain('Add at least 5 items');
    expect(text()).toContain('You currently have 4');
    expect(byId('boost-list-new')).toBeUndefined();
    expect(paths()).toEqual(['/business-boosts?limit=30&includeEligibility=true']);
    await tr.act(async () => byId('boost-unavailable-items')?.props.onPress?.());
    expect(state.navigate).toHaveBeenCalledWith('BusinessItemsList');
  });

  it('hides promotion in an unsupported country but keeps previous boosts accessible', async () => {
    await mount(<BusinessBoostHomeCard eligibility={{ ...country, hasExistingBoosts: true }} />);
    expect(byId('home-boost-start')).toBeUndefined();
    expect(byId('home-boost-history')).toBeDefined();
    await tr.act(async () => current?.unmount());

    serverEligibility = country;
    await mount(<BusinessBoostsScreen />);
    expect(text()).toContain('Boosts are not available in your country yet');
    expect(byId('boost-list-new')).toBeUndefined();
    expect(byId('boost-unavailable-items')).toBeUndefined();
    expect(paths().some((p) => p.includes('/packages'))).toBe(false);
  });

  it('shows the normal card when the business sold recently', async () => {
    await mount(<BusinessBoostHomeCard eligibility={recent} />);
    expect(byId('home-boost-card')).toBeDefined();
    expect(byId('home-boost-nudge')).toBeUndefined();
    expect(text()).toContain('Boost your business');
    await tr.act(async () => byId('home-boost-start')?.props.onPress?.());
    expect(state.navigate).toHaveBeenCalledWith('BusinessBoostCreate', undefined);
    await tr.act(async () => current?.unmount());

    await mount(<BusinessBoostsScreen />);
    expect(byId('boost-list-new')).toBeDefined();
    expect(byId('boost-unavailable')).toBeUndefined();
  });

  it('suggests promoting when there were no sales in 15 days', async () => {
    await mount(<BusinessBoostHomeCard eligibility={stale} />);
    expect(byId('home-boost-nudge')).toBeDefined();
    expect(text()).toContain('Get your store noticed');
    expect(text()).not.toContain('No sales in the last');
    expect(text()).toContain('Have you thought about promoting your business?');
    expect(text()).toContain('Promote my business');
    await tr.act(async () => byId('home-boost-start')?.props.onPress?.());
    expect(state.navigate).toHaveBeenCalledWith('BusinessBoostCreate', undefined);
    expect(state.request).not.toHaveBeenCalled();
  });

  it('hides the card when eligibility is unknown', async () => {
    await mount(<BusinessBoostHomeCard eligibility={null} />);
    expect(byId('home-boost-card')).toBeUndefined();
    expect(byId('home-boost-nudge')).toBeUndefined();
  });

  it('reuses dashboard eligibility for the store shortcut', async () => {
    setDashboardAggregatesCache({ boostEligibility: recent } as DashboardAggregates);
    await mount(<BoostStoreButton onPress={vi.fn()} />);
    expect(byId('location-boost')).toBeDefined();
    expect(state.request).not.toHaveBeenCalled();
  });

  it('loads store shortcut eligibility once and hides it when ineligible', async () => {
    serverEligibility = few;
    await mount(<BoostStoreButton onPress={vi.fn()} />);
    expect(byId('location-boost')).toBeUndefined();
    expect(paths()).toEqual(['/business-boosts/eligibility']);
  });
});
