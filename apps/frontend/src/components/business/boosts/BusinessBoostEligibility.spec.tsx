import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { BoostEligibility } from '../../../utils/boostEligibility';

import { clearDashboardDataCache, dashboardCacheKeys, writeDashboardCache } from '../../../utils/dashboardDataCache';
import { rememberOwnBoostBusiness } from '../../../hooks/useBusinessBoosts';
import BusinessBoostsPage from '../../pages/BusinessBoostsPage';
import { BusinessBoostHomeCard } from './BusinessBoostHomeCard';
import { BoostStoreButton } from './BoostUnavailable';

const mockGet = jest.fn();
const mockClient = { get: (...args: unknown[]) => mockGet(...args) };

jest.mock('../../../hooks/useApiClient', () => ({ useApiClient: () => mockClient }));
jest.mock('../../seo/SEOHead', () => ({ __esModule: true, default: () => null }));
jest.mock('./BoostParts', () => ({
  BOOST_ACCENT: { main: '#F5B91E', text: '#7A5200', tint: '#FBEFD0', ink: '#1B1300' },
  BoostOnBehalfBanner: () => null,
  BoostProgress: () => null,
  BoostStatusPill: () => null,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (key: string, fallback?: string, opts?: Record<string, unknown>) => {
      let out = fallback ?? key;
      if (opts) for (const [k, v] of Object.entries(opts)) out = out.split('{{' + k + '}}').join(String(v));
      return out;
    },
  }),
}));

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
  ...recent, lastSaleAt: null, daysSinceLastSale: null, suggestPromoteNoRecentSales: true,
};

let serverEligibility: BoostEligibility = recent;

function show(el: React.ReactElement) {
  return render(
    <MemoryRouter initialEntries={['/business/boosts']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/business/boosts" element={el} />
        <Route path="/business/boosts/new" element={<div>Create boost page</div>} />
        <Route path="/business/items" element={<div>Items page</div>} />
      </Routes>
    </MemoryRouter>
  );
}
const paths = () => mockGet.mock.calls.map((c) => String(c[0]));

beforeEach(() => {
  clearDashboardDataCache();
  mockGet.mockReset();
  serverEligibility = recent;
  mockGet.mockImplementation(async (path: string) => {
    if (path.startsWith('/business-boosts?')) return { data: { success: true, data: [], eligibility: serverEligibility } };
    if (path.startsWith('/business-boosts/eligibility')) return { data: { success: true, data: serverEligibility } };
    if (path.startsWith('/business-boosts/packages')) return { data: { success: true, data: [] } };
    throw new Error('Unexpected request ' + path);
  });
});

describe('web boost eligibility', () => {
  it('hides the dashboard card with fewer than 5 items and explains how to unlock boosts', async () => {
    const home = show(<BusinessBoostHomeCard eligibility={few} />);
    expect(screen.queryByTestId('home-boost-card')).toBeNull();
    home.unmount();

    serverEligibility = few;
    show(<BusinessBoostsPage />);
    expect(await screen.findByTestId('boost-unavailable')).toBeTruthy();
    expect(screen.getByText(/Add at least 5 items/)).toBeTruthy();
    expect(screen.queryByTestId('boost-list-new')).toBeNull();
    expect(paths()).toEqual(['/business-boosts?limit=30&includeEligibility=true']);
    fireEvent.click(screen.getByTestId('boost-unavailable-items'));
    expect(await screen.findByText('Items page')).toBeTruthy();
  });

  it('hides promotion in an unsupported country but keeps previous boosts accessible', async () => {
    const home = show(<BusinessBoostHomeCard eligibility={{ ...country, hasExistingBoosts: true }} />);
    expect(screen.queryByTestId('home-boost-start')).toBeNull();
    expect(screen.getByTestId('home-boost-history')).toBeTruthy();
    home.unmount();

    serverEligibility = country;
    show(<BusinessBoostsPage />);
    expect(await screen.findByText(/Boosts are not available in your country yet/)).toBeTruthy();
    expect(screen.queryByTestId('boost-list-new')).toBeNull();
    expect(screen.queryByTestId('boost-unavailable-items')).toBeNull();
    expect(paths().some((p) => p.includes('/packages'))).toBe(false);
  });

  it('shows the normal card when the business sold recently', async () => {
    const home = show(<BusinessBoostHomeCard eligibility={recent} />);
    expect(screen.getByTestId('home-boost-card')).toBeTruthy();
    expect(screen.queryByTestId('home-boost-nudge')).toBeNull();
    fireEvent.click(screen.getByTestId('home-boost-start'));
    expect(await screen.findByText('Create boost page')).toBeTruthy();
    home.unmount();

    show(<BusinessBoostsPage />);
    expect(await screen.findByTestId('boost-list-new')).toBeTruthy();
    expect(screen.queryByTestId('boost-unavailable')).toBeNull();
  });

  it('suggests promoting when there were no sales in 15 days', async () => {
    show(<BusinessBoostHomeCard eligibility={stale} />);
    expect(screen.getByTestId('home-boost-nudge')).toBeTruthy();
    expect(screen.getByText(/Have you thought about promoting your business\?/)).toBeTruthy();
    // Never sold: keeps its own title, shares the new body.
    expect(screen.getByText('Help shoppers discover your store')).toBeTruthy();
    expect(mockGet).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Promote my business'));
    expect(await screen.findByText('Create boost page')).toBeTruthy();
  });

  it('uses the new promote copy when the last sale is older than 15 days', () => {
    show(
      <BusinessBoostHomeCard
        eligibility={{ ...stale, lastSaleAt: '2026-12-01T10:00:00.000Z', daysSinceLastSale: 26 }}
      />
    );
    expect(screen.getByTestId('home-boost-nudge')).toBeTruthy();
    expect(screen.getByText('Get your store noticed')).toBeTruthy();
    expect(screen.queryByText(/No sales in the last/)).toBeNull();
    expect(screen.getByText(/Have you thought about promoting your business\?/)).toBeTruthy();
  });

  it('hides the card when eligibility is unknown', () => {
    show(<BusinessBoostHomeCard eligibility={null} />);
    expect(screen.queryByTestId('home-boost-card')).toBeNull();
    expect(screen.queryByTestId('home-boost-nudge')).toBeNull();
  });

  it('reuses dashboard eligibility for the store shortcut', () => {
    rememberOwnBoostBusiness('biz-1');
    writeDashboardCache(dashboardCacheKeys.aggregates('biz-1'), { boostEligibility: recent });
    show(<BoostStoreButton locationId="loc-1" />);
    expect(screen.getByTestId('location-boost')).toBeTruthy();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('loads store shortcut eligibility and hides it when ineligible', async () => {
    serverEligibility = country;
    show(<BoostStoreButton locationId="loc-1" />);
    await waitFor(() => expect(paths()).toEqual(['/business-boosts/eligibility']));
    expect(screen.queryByTestId('location-boost')).toBeNull();
  });
});
