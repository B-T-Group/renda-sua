import { render, screen } from '@testing-library/react';
import React from 'react';
import { lastUsedLocationKey } from '../../utils/addItemLastLocationStorage';
import UrlProductImportPage from './UrlProductImportPage';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) =>
      typeof fallback === 'string' ? fallback : key,
    i18n: { language: 'en' },
  }),
}));
jest.mock('react-router-dom', () => ({
  Navigate: () => null,
  useNavigate: () => jest.fn(),
  useSearchParams: () => [new URLSearchParams()],
}));
jest.mock('../../hooks/useBusinessCatalogScope', () => ({
  useBusinessCatalogScope: () => ({ effectiveBusinessId: 'b1' }),
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({ profile: { business: { id: 'b1' } } }),
}));
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}));
jest.mock('../../hooks/useBusinessLocations', () => ({
  useBusinessLocations: () => ({
    locations: [
      { id: 'older', name: 'Older shop', created_at: '2026-01-01T00:00:00Z' },
      { id: 'newest', name: 'Newest shop', created_at: '2026-06-01T00:00:00Z' },
    ],
    loading: false,
  }),
}));
jest.mock('../../hooks/useSellerCommissionRate', () => ({
  useSellerCommissionRate: () => 7,
}));
jest.mock('../seo/SEOHead', () => ({ __esModule: true, default: () => null }));
jest.mock('../business/url-import/AddItemMethodChooser', () => ({
  __esModule: true,
  default: (props: { locationId?: string }) => (
    <div data-testid="chooser-location">{props.locationId ?? ''}</div>
  ),
}));
jest.mock('../business/url-import/UrlImportPasteStep', () => ({
  __esModule: true,
  default: (props: { locationId: string }) => (
    <div data-testid="paste-location">{props.locationId}</div>
  ),
}));

describe('UrlProductImportPage default location', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders and pre-selects the last used location', () => {
    // Regression: readLastUsedLocationId lives in addItemLastLocationStorage;
    // importing it from addItemLocationDefault made it undefined and crashed
    // this effect as soon as the business had locations.
    window.localStorage.setItem(lastUsedLocationKey('b1'), 'older');
    render(<UrlProductImportPage />);
    expect(screen.getByTestId('paste-location').textContent).toBe('older');
    expect(screen.getByTestId('chooser-location').textContent).toBe('older');
  });

  it('falls back to the most recent location when none was used before', () => {
    render(<UrlProductImportPage />);
    expect(screen.getByTestId('paste-location').textContent).toBe('newest');
  });
});
