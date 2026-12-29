/**
 * Regression: /items went blank on Safari (iPhone and Mac) right after items
 * loaded, because the deferred curated-rail effect referenced the bare
 * `requestIdleCallback` identifier, which Safari does not define.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ItemsPage from './ItemsPage';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) =>
      typeof fallback === 'string' ? fallback : key,
    i18n: { language: 'en', changeLanguage: jest.fn() },
  }),
  Trans: ({ children }: { children?: React.ReactNode }) => children,
  initReactI18next: { type: '3rdParty', init: jest.fn() },
}));

const loadedItem = {
  id: 'inv-1',
  business_location_id: 'loc-1',
  item_id: 'item-1',
  computed_available_quantity: 3,
  selling_price: 10,
  is_active: true,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  item: { id: 'item-1', name: 'Safari Test Item', item_images: [] },
};

const mockRequests: Array<{ enabled?: boolean; limit?: number; sort?: string; cluster_similar?: boolean }> = [];
let mockExperience = false;
jest.mock('../../hooks/useInventoryItems', () => ({
  useInventoryItems: (opts?: { enabled?: boolean; limit?: number }) => {
    mockRequests.push(opts ?? {});
    return {
    inventoryItems: opts?.enabled === false ? [] : [loadedItem],
    matchedStores: [],
    loading: false,
    loadingMore: false,
    error: null,
    pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
    refetch: jest.fn(),
    loadMore: jest.fn(),
    };
  },
}));
jest.mock('../../contexts/SessionAuthContext', () => ({
  useSessionAuth: () => ({ isAuthenticated: false, user: null }),
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({ profile: null }),
}));
jest.mock('../../contexts/CartContext', () => ({
  useCart: () => ({ addToCart: jest.fn(), cartItems: [] }),
}));
jest.mock('../../hooks', () => ({
  useOrders: () => ({ orders: [], refreshOrders: jest.fn() }),
}));
jest.mock('../../hooks/useLoginMethodDialog', () => ({
  useLoginMethodDialog: () => ({ openLoginDialog: jest.fn(), loginMethodDialog: null }),
}));
jest.mock('../../hooks/useNearbyAgents', () => ({ useNearbyAgents: () => ({ agents: [] }) }));
jest.mock('../../hooks/usePublicBrowserGeo', () => ({
  usePublicBrowserGeo: () => null,
  usePublicBrowserGeoSettled: () => ({ coords: null, settled: true }),
}));
jest.mock('../../hooks/useTrackItemView', () => ({ useTrackItemView: () => ({ trackView: jest.fn() }) }));
jest.mock('../../hooks/useMetaAddToCartTrack', () => ({ useMetaAddToCartTrack: () => jest.fn() }));
jest.mock('../../hooks/useClientFlags', () => ({
  useClientFlags: () => ({ flags: { catalog_experience_v1: mockExperience, discovery_sort_v1: false } }),
}));
jest.mock('../../hooks/useCatalogGeoParams', () => ({
  useCatalogGeoParams: () => ({}),
  catalogGeoQueryParams: () => ({}),
}));
jest.mock('../../hooks/useSearchRecovery', () => ({
  useSearchRecovery: () => ({ recovery: null, fetchRecovery: jest.fn(), reset: jest.fn() }),
}));
jest.mock('../../hooks/useTrackSiteEvent', () => ({
  SITE_EVENT_INVENTORY_SORT_SELECT: 'a',
  SITE_EVENT_SEARCH_RESULTS_SHOWN: 'b',
  SITE_EVENT_SEARCH_SORT_CHANGED: 'c',
  SITE_EVENT_SEARCH_EMPTY_SHOWN: 'd',
  SITE_EVENT_SEARCH_EMPTY_RUNG_CLICKED: 'e',
  SITE_EVENT_SEARCH_FILTER_REMOVED_FROM_EMPTY: 'f',
  SITE_EVENT_CARD_RATING_SHOWN: 'g',
  useTrackSiteEvent: () => ({ trackSiteEvent: jest.fn() }),
}));
jest.mock('../../hooks/useCatalogVariantFlow', () => ({
  useCatalogVariantFlow: () => ({ requestAddToCart: jest.fn() }),
}));
jest.mock('../../hooks/useCollections', () => ({
  useCollections: () => ({ collections: [], loading: false }),
}));
jest.mock('../../hooks/useCatalogStores', () => ({
  useCatalogStores: () => ({ stores: [], loading: false }),
}));
jest.mock('../../hooks/useMarket', () => ({
  useMarket: () => ({ selectedMarket: { countryCode: 'CA', currency: 'CAD' } }),
}));

jest.mock('../common/DashboardItemCard', () => ({
  __esModule: true,
  default: ({ item }: { item: { item?: { name?: string } } }) => (
    <div data-testid="item-card">{item?.item?.name}</div>
  ),
}));
jest.mock('../common/AppDownloadBanner', () => ({ __esModule: true, default: () => null }));
jest.mock('../common/InGridAppPromoTile', () => ({ __esModule: true, default: () => null }));
jest.mock('../common/FeaturedCollectionsRow', () => ({ FeaturedCollectionsRow: () => null }));
jest.mock('../common/BrowseStoresStrip', () => ({ __esModule: true, default: () => null }));
jest.mock('../common/ItemsPageFilter', () => ({ __esModule: true, default: () => null }));
jest.mock('../common/ClientHomeOrdersStrip', () => ({ __esModule: true, default: () => null }));
jest.mock('../common/AssistantHomeEntry', () => ({ __esModule: true, default: () => null }));
jest.mock('../common/OrderActionCard', () => ({ __esModule: true, default: () => null }));
jest.mock('../common/StatusBadge', () => ({ __esModule: true, default: () => null }));
jest.mock('../common/AddressAlert', () => ({ __esModule: true, default: () => null }));
jest.mock('../common/ItemCardSkeleton', () => ({ __esModule: true, default: () => null }));
jest.mock('../common/CatalogSortControl', () => ({ __esModule: true, default: () => null }));
jest.mock('../common/EmptySearchRecovery', () => ({
  __esModule: true,
  default: () => null,
  SearchCorrectionBanner: () => null,
}));
jest.mock('../common/CatalogVariantPickerDialog', () => ({ __esModule: true, default: () => null }));
jest.mock('../catalog/CatalogShortcutButton', () => ({ CatalogShortcutButton: () => null }));
jest.mock('../catalog-experience/CatalogExperience', () => ({ CatalogExperience: () => null }));
jest.mock('../dialogs/TrackOrderModal', () => ({ TrackOrderModal: () => null }));
jest.mock('../seo/SEOHead', () => ({ __esModule: true, default: () => null }));


type IdleWindow = Window & {
  requestIdleCallback?: unknown;
  cancelIdleCallback?: unknown;
};

/** Phone-sized viewport, as on a mobile browser. */
function setMobileViewport() {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 844 });
  window.matchMedia = ((query: string) => ({
    matches: false, // narrower than md: mobile layout
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  })) as unknown as typeof window.matchMedia;
}

describe('ItemsPage on Safari (no requestIdleCallback)', () => {
  const w = window as IdleWindow;
  const originalRic = w.requestIdleCallback;
  const originalCic = w.cancelIdleCallback;
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    setMobileViewport();
    // Safari throws ReferenceError on the bare identifier; emulate by removing it.
    delete w.requestIdleCallback;
    delete w.cancelIdleCallback;
  });

  afterEach(() => {
    if (originalRic) w.requestIdleCallback = originalRic;
    if (originalCic) w.cancelIdleCallback = originalCic;
    window.matchMedia = originalMatchMedia;
  });

  it('keeps loaded items on screen in a mobile viewport after items load', async () => {
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => errors.push(e.error ?? e.message);
    window.addEventListener('error', onError);
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      render(
        <MemoryRouter initialEntries={['/items']}>
          <ItemsPage />
        </MemoryRouter>
      );
      // The deferred effect runs after items load; give timers a tick.
      await new Promise((r) => setTimeout(r, 20));
      await waitFor(() => {
        expect(screen.getByText('Safari Test Item')).toBeInTheDocument();
      });
      expect(errors).toEqual([]);
    } finally {
      window.removeEventListener('error', onError);
      spy.mockRestore();
    }
  });

  it('still defers curated rails through requestIdleCallback when the browser supports it', async () => {
    const ric = jest.fn((cb: () => void) => {
      setTimeout(cb, 0);
      return 1;
    });
    w.requestIdleCallback = ric;
    w.cancelIdleCallback = jest.fn();
    render(
      <MemoryRouter initialEntries={['/items']}>
        <ItemsPage />
      </MemoryRouter>
    );
    await waitFor(() => expect(ric).toHaveBeenCalled());
    expect(screen.getByText('Safari Test Item')).toBeInTheDocument();
  });
});

describe('ItemsPage flat feed', () => {
  const originalMatchMedia = window.matchMedia;
  afterEach(() => {
    mockExperience = false;
    mockRequests.length = 0;
    window.matchMedia = originalMatchMedia;
  });

  it('loads 50 clustered items and keeps them in the grid when curated rails are hidden', async () => {
    mockExperience = true;
    setMobileViewport();
    const base = window.matchMedia;
    window.matchMedia = ((query: string) => ({ ...base(query), matches: true })) as typeof window.matchMedia;
    render(
      <MemoryRouter initialEntries={['/items']}>
        <ItemsPage />
      </MemoryRouter>
    );
    await new Promise((r) => setTimeout(r, 20));
    await waitFor(() => expect(screen.getAllByTestId('item-card')).toHaveLength(1));
    expect(mockRequests).toContainEqual(expect.objectContaining({ limit: 50, cluster_similar: true }));
    expect(mockRequests.filter((r) => r.enabled && (r.sort === 'deals' || r.sort === 'top_rated'))).toEqual([]);
  });
});
