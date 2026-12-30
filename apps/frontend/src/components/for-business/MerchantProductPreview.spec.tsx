import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import React, { StrictMode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { theme } from '../../theme/theme';
import MerchantProductPreview from './MerchantProductPreview';
import { ProductPreviewCard } from '../home/BrowseProductsPreviewSection';
import { resetMerchantPreviewCache } from './MerchantProductPreviewContent';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';

const mockGet = jest.fn();
const mockApi = { get: mockGet };
let mockLanguage: 'en' | 'fr' = 'en';
const mockGeo = { ready: true, country_code: 'CM' };

// These tests cover the public page as seen by a signed-out visitor.
jest.mock('../../contexts/SessionAuthContext', () => {
  const session = () => ({
    isAuthenticated: false,
    isSessionReady: true,
    isLoading: false,
    user: null,
  });
  return { useSessionAuth: session, useOptionalSessionAuth: session };
});

jest.mock('../../hooks/useApiClient', () => ({ useApiClient: () => mockApi }));
jest.mock('../../contexts/MarketContext', () => ({
  useMarket: () => ({
    selectedMarket: { countryCode: 'CM', name: 'Cameroun' },
    markets: [],
    mode: 'MANUAL',
    hydrated: true,
    setMarket: jest.fn(),
  }),
}));
jest.mock('../../hooks/useCatalogGeoParams', () => ({
  useCatalogGeoParams: () => mockGeo,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => {
      let value: unknown =
        mockLanguage === 'fr'
          ? jest.requireActual('../../../public/locales/fr.json')
          : jest.requireActual('../../../public/locales/en.json');
      for (const part of key.split('.')) {
        value =
          value && typeof value === 'object'
            ? (value as Record<string, unknown>)[part]
            : undefined;
      }
      return typeof value === 'string' ? value : fallback ?? key;
    },
    i18n: { language: mockLanguage },
  }),
}));

let intersect: (() => void) | null = null;
class Observer {
  constructor(private cb: IntersectionObserverCallback) {}
  observe() {
    intersect = () =>
      this.cb(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver
      );
  }
  disconnect(): void {
    return undefined;
  }
  unobserve(): void {
    return undefined;
  }
}

const item = {
  id: 'inv-1',
  selling_price: 1000,
  client_price: 1070,
  item: {
    name: 'Blue dress',
    currency: 'XAF',
    item_images: [{ image_url: 'https://images.example/dress.jpg' }],
  },
};

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

function renderPreview() {
  return render(
    <StrictMode>
      <ThemeProvider theme={theme}>
        <MemoryRouter initialEntries={['/for-business?utm_source=facebook']}>
          <MerchantProductPreview />
          <Where />
        </MemoryRouter>
      </ThemeProvider>
    </StrictMode>
  );
}

describe('For Business product preview', () => {
  const original = globalThis.IntersectionObserver;

  beforeEach(() => {
    resetMerchantPreviewCache();
    mockGet.mockReset();
    mockLanguage = 'en';
    mockGeo.ready = true;
    mockGeo.country_code = 'CM';
    intersect = null;
    globalThis.IntersectionObserver =
      Observer as unknown as typeof IntersectionObserver;
    globalThis.fetch = jest.fn().mockResolvedValue({ ok: true });
  });
  afterAll(() => {
    globalThis.IntersectionObserver = original;
  });

  it('loads once when approaching the section and shows buyer prices', async () => {
    mockGet.mockResolvedValue({
      success: true,
      data: {
        success: true,
        data: {
          items: [
            item,
            {
              ...item,
              id: 'inv-2',
              client_price: null,
              item: { ...item.item, name: 'No buyer price' },
            },
          ],
        },
      },
    });
    renderPreview();
    expect(mockGet).not.toHaveBeenCalled();
    await act(async () => intersect?.());
    const card = (await screen.findByText('Blue dress')).closest('a');
    expect(card?.getAttribute('href')).toBe('/items/inv-1');
    const image = card?.querySelector('img') as HTMLImageElement;
    expect(getComputedStyle(image).objectFit).toBe('contain');

    const home = render(
      <ThemeProvider theme={theme}>
        <MemoryRouter>
          <ProductPreviewCard item={item} />
        </MemoryRouter>
      </ThemeProvider>
    );
    const homeImage = home.container.querySelector('img') as HTMLImageElement;
    expect(getComputedStyle(homeImage).objectFit).toBe('cover');
    expect(homeImage.getAttribute('height')).toBe('160');
    expect(card?.textContent?.replace(/\s/g, '')).toContain('1,070');
    expect(screen.queryByText('No buyer price')).toBeNull();
    expect(
      screen.getByRole('heading', { name: en.forBusiness.productPreview.title })
    ).toBeTruthy();
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet).toHaveBeenCalledWith('/merchant-preview/items', {
      params: { country_code: 'CM' },
    });

    fireEvent.click(
      screen.getByRole('link', { name: en.forBusiness.cta.primary })
    );
    expect(screen.getByTestId('where').textContent).toBe(
      '/signup?intent=business_sell&utm_source=facebook'
    );
  });

  it('reuses cached items and renders French copy', async () => {
    mockGet.mockResolvedValue({
      data: { success: true, data: { items: [item] } },
    });
    mockLanguage = 'fr';
    const first = renderPreview();
    await act(async () => intersect?.());
    expect(
      await screen.findByRole('heading', {
        name: fr.forBusiness.productPreview.title,
      })
    ).toBeTruthy();
    first.unmount();
    renderPreview();
    await act(async () => intersect?.());
    expect(await screen.findByText('Blue dress')).toBeTruthy();
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('hides the section when the request fails or no items are available', async () => {
    mockGet.mockRejectedValueOnce(new Error('offline'));
    const first = renderPreview();
    await act(async () => intersect?.());
    await waitFor(() =>
      expect(screen.queryByTestId('product-preview-loading')).toBeNull()
    );
    await waitFor(() => expect(screen.queryByRole('heading')).toBeNull());
    expect(screen.getByTestId('product-preview-anchor').textContent).toBe('');
    first.unmount();

    mockGet.mockResolvedValue({ data: { success: true, data: { items: [] } } });
    renderPreview();
    await act(async () => intersect?.());
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByTestId('product-preview-anchor').textContent).toBe('')
    );
  });

  it('waits for the market before requesting items', async () => {
    mockGeo.ready = false;
    renderPreview();
    await act(async () => intersect?.());
    expect(await screen.findByTestId('product-preview-loading')).toBeTruthy();
    expect(mockGet).not.toHaveBeenCalled();
  });
});
