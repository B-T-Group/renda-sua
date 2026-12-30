import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import React, { StrictMode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { theme } from '../../theme/theme';
import ForBusinessPage from '../pages/ForBusinessPage';
import Footer from '../layout/Footer';
import { LoadingProvider } from '../../contexts/LoadingContext';
import { resetForBusinessPageViewGuard } from '../../utils/forBusinessTracking';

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

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultValue?: string) => (typeof defaultValue === 'string' ? defaultValue : key),
    i18n: { language: 'fr-CA' },
  }),
}));
jest.mock('../../hooks/useSEO', () => ({ useSEO: (c: unknown) => c }));
jest.mock('../seo', () => ({ SEOHead: () => null }));

class IntersectionObserverStub {
  observe(_target?: Element): void {
    return undefined;
  }
  unobserve(): void {
    return undefined;
  }
  disconnect(): void {
    return undefined;
  }
  takeRecords() {
    return [];
  }
}
(globalThis as unknown as Record<string, unknown>).IntersectionObserver = IntersectionObserverStub;

const marketState = { hydrated: true, mode: 'MANUAL', code: 'CA' };
jest.mock('../../contexts/MarketContext', () => ({
  useMarket: () => ({
    selectedMarket: marketState.hydrated
      ? { countryCode: marketState.code, name: marketState.code === 'CA' ? 'Canada' : 'Cameroun' }
      : null,
    markets: [],
    mode: marketState.mode,
    hydrated: marketState.hydrated,
    setMarket: jest.fn(),
  }),
}));

const pricingCalls: Array<{ code: string | null | undefined; enabled: boolean | undefined }> = [];
jest.mock('../../hooks/usePublicBusinessPricing', () => ({
  usePublicBusinessPricing: (code: string | null | undefined, options?: { enabled?: boolean }) => {
    pricingCalls.push({ code, enabled: options?.enabled });
    if (options?.enabled === false) return { pricing: null, loading: true };
    return {
      pricing: {
        countryCode: code,
        itemCommissionPercent: code === 'CA' ? 12 : 7,
        restaurantCommissionPercent: 5,
        plans: [],
        launchPromo: null,
      },
      loading: false,
    };
  },
}));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

const renderPage = (url: string, strict = false, withFooter = false) => {
  const tree = (
    <ThemeProvider theme={theme}>
      <MemoryRouter initialEntries={[url]}>
        <ForBusinessPage />
        {withFooter && (
          <>
            <footer data-testid="widget-footer" />
            <LoadingProvider>
              <Footer />
            </LoadingProvider>
          </>
        )}
        <Where />
      </MemoryRouter>
    </ThemeProvider>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
};

const bodies = (fetchMock: jest.Mock) =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));

describe('/for-business page', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    resetForBusinessPageViewGuard();
    pricingCalls.length = 0;
    localStorage.clear();
    sessionStorage.clear();
    marketState.hydrated = true;
    marketState.mode = 'MANUAL';
    marketState.code = 'CA';
    fetchMock = jest.fn().mockResolvedValue({ ok: true });
    (globalThis as unknown as Record<string, unknown>).fetch = fetchMock;
    (window as unknown as Record<string, unknown>).fbq = jest.fn();
  });

  it('sends one for_business.page_viewed with attribution, locale and market, even in StrictMode', () => {
    renderPage('/for-business?utm_source=facebook&utm_campaign=merchants&fbclid=IwAR1', true);
    const views = bodies(fetchMock).filter((b) => b.eventType === 'for_business.page_viewed');
    expect(views).toHaveLength(1);
    expect(views[0].subjectType).toBeUndefined();
    expect(views[0].metadata).toEqual(
      expect.objectContaining({
        utm_source: 'facebook',
        utm_campaign: 'merchants',
        fbclid: 'IwAR1',
        locale: 'fr',
        market: 'CA',
      })
    );
  });

  it('every business signup CTA links to /signup?intent=business_sell with attribution preserved', () => {
    renderPage('/for-business?utm_source=facebook&fbclid=IwAR1');
    const links = screen
      .getAllByRole('link')
      .filter((a) => (a.getAttribute('href') ?? '').startsWith('/signup'));
    expect(links.length).toBeGreaterThanOrEqual(5);
    for (const a of links) {
      const href = a.getAttribute('href') ?? '';
      expect(href).not.toContain('persona=');
      expect(href).toContain('utm_source=facebook');
      expect(href).toContain('fbclid=IwAR1');
    }
    const sellLinks = links.filter((a) => a.getAttribute('href')?.includes('intent=business_sell'));
    const rentLinks = links.filter((a) => a.getAttribute('href')?.includes('intent=business_rent'));
    const restaurantLinks = links.filter((a) =>
      a.getAttribute('href')?.includes('intent=business_restaurant')
    );
    expect(sellLinks.length).toBe(
      links.length - rentLinks.length - restaurantLinks.length
    );
    expect(restaurantLinks.length).toBeGreaterThanOrEqual(2);
  });

  it('hero keeps the store CTA primary and adds a restaurant start button', () => {
    renderPage('/for-business?utm_source=facebook');
    const hero = screen.getByTestId('for-business-hero-cta').closest('section') as HTMLElement;
    expect(hero.querySelectorAll('a, button')).toHaveLength(2);
    expect(screen.queryByText('See a demo')).toBeNull();
    expect(screen.getByTestId('for-business-hero-restaurant-cta').getAttribute('href')).toBe(
      '/signup?intent=business_restaurant&utm_source=facebook'
    );
    fetchMock.mockClear();
    fireEvent.click(screen.getByTestId('for-business-hero-cta'));
    const clicks = bodies(fetchMock).filter((b) => b.eventType === 'for_business.cta_clicked');
    expect(clicks).toHaveLength(1);
    expect(clicks[0].metadata).toEqual(
      expect.objectContaining({
        cta_location: 'hero',
        target_intent: 'business_sell',
        utm_source: 'facebook',
      })
    );
    expect(fetchMock.mock.calls[0][1].keepalive).toBe(true);
    expect((window as unknown as Record<string, unknown>).fbq).toHaveBeenCalledWith(
      'track',
      'Lead',
      expect.objectContaining({ content_name: 'for_business', content_category: 'hero' })
    );
    expect(screen.getByTestId('where').textContent).toBe(
      '/signup?intent=business_sell&utm_source=facebook'
    );
  });

  it('restaurant hero CTA goes to intent=business_restaurant with attribution', () => {
    renderPage('/for-business?utm_source=facebook&fbclid=IwAR1');
    fetchMock.mockClear();
    fireEvent.click(screen.getByTestId('for-business-hero-restaurant-cta'));
    const clicks = bodies(fetchMock).filter((b) => b.eventType === 'for_business.cta_clicked');
    expect(clicks).toHaveLength(1);
    expect(clicks[0].metadata.cta_location).toBe('hero_restaurant');
    expect(screen.getByTestId('where').textContent).toBe(
      '/signup?intent=business_restaurant&utm_source=facebook&fbclid=IwAR1'
    );
  });

  it('pricing CTA goes to intent=business_sell and tracks cta_location=pricing', () => {
    renderPage('/for-business');
    fetchMock.mockClear();
    fireEvent.click(screen.getByRole('link', { name: 'Create your store for free' }));
    const clicks = bodies(fetchMock).filter((b) => b.eventType === 'for_business.cta_clicked');
    expect(clicks[0].metadata.cta_location).toBe('pricing');
    expect(screen.getByTestId('where').textContent).toBe('/signup?intent=business_sell');
  });

  it('shows the Promote your business highlight and the comparison table', () => {
    renderPage('/for-business');
    expect(screen.getByText('Promote your business')).toBeTruthy();
    expect(screen.getByText('See which items attract customers most')).toBeTruthy();
    expect(screen.getByText('Facebook Marketplace')).toBeTruthy();
  });

  it('does not flash default-market rates or fetch pricing before the market is resolved', () => {
    marketState.hydrated = false;
    marketState.mode = 'AUTO';
    marketState.code = 'CM';
    renderPage('/for-business');
    expect(pricingCalls.every((c) => c.enabled === false)).toBe(true);
    expect(screen.queryByText('7%')).toBeNull();
    expect(screen.queryByText('12%')).toBeNull();
  });

  it('shows the resolved market rates', () => {
    renderPage('/for-business');
    expect(screen.getByText('12%')).toBeTruthy();
    expect(screen.getByText('5%')).toBeTruthy();
  });
  describe('sticky mobile CTA', () => {
    const observers: TrackingObserver[] = [];

    class TrackingObserver extends IntersectionObserverStub {
      targets: Element[] = [];
      disconnected = false;
      constructor(public callback: IntersectionObserverCallback) {
        super();
        observers.push(this);
      }
      override observe(target?: Element): void {
        if (target) this.targets.push(target);
      }
      override disconnect(): void {
        this.disconnected = true;
        super.disconnect();
      }
    }

    const setIntersection = (target: Element, isIntersecting: boolean) => {
      act(() => {
        for (const observer of observers) {
          if (!observer.disconnected && observer.targets.includes(target)) {
            observer.callback(
              [{ target, isIntersecting } as IntersectionObserverEntry],
              observer as unknown as IntersectionObserver
            );
          }
        }
      });
    };

    const scrollTo = (y: number) => {
      Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: y });
      fireEvent.scroll(window);
    };

    const expectSticky = (shown: boolean) => {
      const cta = screen.getByTestId('for-business-sticky-cta');
      const bar = cta.parentElement?.parentElement as HTMLElement;
      expect(bar.getAttribute('aria-hidden')).toBe(String(!shown));
      expect(cta.getAttribute('tabindex')).toBe(String(shown ? 0 : -1));
      const style = window.getComputedStyle(bar);
      expect(style.transform).toBe(shown ? 'translateY(0)' : 'translateY(calc(110% + var(--app-download-banner-height, 0px)))');
      expect(style.pointerEvents).toBe(shown ? 'auto' : 'none');
    };

    beforeEach(() => {
      observers.length = 0;
      Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
      (globalThis as unknown as Record<string, unknown>).IntersectionObserver = TrackingObserver;
    });

    afterEach(() => {
      (globalThis as unknown as Record<string, unknown>).IntersectionObserver = IntersectionObserverStub;
      Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
    });

    it('appears after the hero and hides while the final CTA, related pages or footer are visible', () => {
      const view = renderPage('/for-business', false, true);
      const finalCta = screen.getByText('Ready to grow your business?').closest('section') as HTMLElement;
      const related = screen.getByRole('region', { name: 'Explore more on Rendasua' }).parentElement as HTMLElement;
      const footer = view.container.querySelector(
        'footer:not([data-testid="widget-footer"])'
      ) as HTMLElement;
      expectSticky(false);

      scrollTo(600);
      expectSticky(true);

      // Other widgets, such as the WhatsApp chat, also contain footer elements.
      expect(
        observers.some((observer) =>
          observer.targets.includes(screen.getByTestId('widget-footer'))
        )
      ).toBe(false);

      setIntersection(finalCta, true);
      expectSticky(false);

      setIntersection(related, true);
      setIntersection(finalCta, false);
      expectSticky(false);

      setIntersection(footer, true);
      setIntersection(related, false);
      expectSticky(false);

      setIntersection(footer, false);
      expectSticky(true);

      fetchMock.mockClear();
      fireEvent.click(screen.getByTestId('for-business-sticky-cta'));
      const clicks = bodies(fetchMock).filter((b) => b.eventType === 'for_business.cta_clicked');
      expect(clicks).toHaveLength(1);
      expect(clicks[0].metadata).toEqual(expect.objectContaining({ cta_location: 'sticky_mobile' }));

      scrollTo(0);
      expectSticky(false);

      view.unmount();
      expect(observers.length).toBeGreaterThan(0);
      expect(observers.every((observer) => observer.disconnected)).toBe(true);
    });
  });
});
