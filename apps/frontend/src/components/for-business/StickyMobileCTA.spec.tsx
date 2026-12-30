import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import React, { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { theme } from '../../theme/theme';
import StickyDownloadBar from '../common/StickyDownloadBar';
import { DeferredFloatingWhatsApp } from '../common/DeferredFloatingWhatsApp';
import StickyMobileCTA from './StickyMobileCTA';

jest.mock('../../contexts/SessionAuthContext', () => ({
  useSessionAuth: () => ({ isAuthenticated: false }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultValue?: string) =>
      typeof defaultValue === 'string' ? defaultValue : key,
  }),
}));
jest.mock('../../hooks/useTrackSiteEvent', () => ({
  useTrackSiteEvent: () => jest.fn(),
  SITE_EVENT_INVENTORY_BROWSE_MORE_CLICK: 'inventory.browse_more_click',
}));
jest.mock('../../hooks/useForBusinessTracking', () => ({
  useForBusinessTracking: () => ({
    signupHref: () => '/signup',
    trackCtaClick: jest.fn(),
  }),
}));
jest.mock('../../hooks/useMarketingCta', () => ({
  useMarketingCta: () => ({ business: null }),
}));
jest.mock('@digicroz/react-floating-whatsapp', () => ({
  FloatingWhatsApp: ({ buttonStyle }: { buttonStyle: React.CSSProperties }) => (
    <div
      data-testid="whatsapp"
      data-bottom={buttonStyle.bottom}
      style={buttonStyle}
    />
  ),
}));

describe('mobile signup bar, app download banner and WhatsApp layout', () => {
  let bannerHeight: number;
  let resizeCallbacks: Map<
    object,
    { callback: ResizeObserverCallback; targets: Set<Element> }
  >;
  const originalResize = globalThis.ResizeObserver;
  const originalMatchMedia = window.matchMedia;

  const rootStyle = () => document.documentElement.style;
  const bar = () =>
    screen.getByTestId('for-business-sticky-cta').parentElement
      ?.parentElement as HTMLElement;
  const barBottomRules = () => {
    const classes = Array.from(bar().classList);
    return Array.from(document.styleSheets)
      .flatMap((sheet) => Array.from(sheet.cssRules))
      .filter((rule): rule is CSSStyleRule => 'selectorText' in rule)
      .filter((rule) =>
        classes.some((name) => rule.selectorText === '.' + name)
      )
      .map((rule) => rule.cssText)
      .join(' ');
  };
  const scrollTo = (y: number) => {
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      writable: true,
      value: y,
    });
    fireEvent.scroll(window);
  };
  const resize = () => {
    act(() => {
      for (const [observer, { callback, targets }] of resizeCallbacks) {
        callback(
          [...targets].map((target) => ({ target } as ResizeObserverEntry)),
          observer as ResizeObserver
        );
      }
    });
  };
  const renderControls = () =>
    render(
      <StrictMode>
        <ThemeProvider theme={theme}>
          <MemoryRouter>
            <StickyMobileCTA />
            <StickyDownloadBar />
            <DeferredFloatingWhatsApp
              whatsappBottomOffset={92}
              hidden={false}
            />
          </MemoryRouter>
        </ThemeProvider>
      </StrictMode>
    );

  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      writable: true,
      value: 0,
    });
    bannerHeight = 125;
    resizeCallbacks = new Map();
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }));
    globalThis.ResizeObserver = class {
      private entry: {
        callback: ResizeObserverCallback;
        targets: Set<Element>;
      };
      constructor(callback: ResizeObserverCallback) {
        this.entry = { callback, targets: new Set() };
        resizeCallbacks.set(this, this.entry);
      }
      observe(target: Element) {
        this.entry.targets.add(target);
      }
      unobserve(target: Element) {
        this.entry.targets.delete(target);
      }
      disconnect() {
        resizeCallbacks.delete(this);
      }
    };
    jest
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        let height = 0;
        if (this.getAttribute('role') === 'banner') height = bannerHeight;
        else if (
          this.querySelector(
            ':scope > .MuiPaper-root [data-testid="for-business-sticky-cta"]'
          )
        )
          height = 76;
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: 390,
          bottom: height,
          width: 390,
          height,
          toJSON: () => ({}),
        } as DOMRect;
      });
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
    jest.useRealTimers();
    globalThis.ResizeObserver = originalResize;
    window.matchMedia = originalMatchMedia;
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      writable: true,
      value: 0,
    });
  });

  it('follows the measured banner height and drops to the bottom after dismissal', async () => {
    const view = renderControls();
    expect(barBottomRules()).toContain(
      'bottom: var(--app-download-banner-height, 0px);'
    );
    expect(rootStyle().getPropertyValue('--for-business-whatsapp-bottom')).toBe(
      ''
    );

    scrollTo(600);
    const banner = await screen.findByRole('banner', {
      name: 'App download banner',
    });
    expect(rootStyle().getPropertyValue('--app-download-banner-height')).toBe(
      '125px'
    );
    expect(rootStyle().getPropertyValue('--for-business-whatsapp-bottom')).toBe(
      '213px'
    );

    bannerHeight = 84;
    resize();
    expect(rootStyle().getPropertyValue('--app-download-banner-height')).toBe(
      '84px'
    );
    expect(rootStyle().getPropertyValue('--for-business-whatsapp-bottom')).toBe(
      '172px'
    );

    scrollTo(0);
    expect(rootStyle().getPropertyValue('--for-business-whatsapp-bottom')).toBe(
      ''
    );
    scrollTo(600);
    expect(rootStyle().getPropertyValue('--for-business-whatsapp-bottom')).toBe(
      '172px'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(banner).not.toBeInTheDocument());
    expect(rootStyle().getPropertyValue('--app-download-banner-height')).toBe(
      ''
    );
    expect(rootStyle().getPropertyValue('--for-business-whatsapp-bottom')).toBe(
      '88px'
    );
    expect(barBottomRules()).toContain(
      'bottom: var(--app-download-banner-height, 0px);'
    );

    view.unmount();
    expect(rootStyle().getPropertyValue('--for-business-whatsapp-bottom')).toBe(
      ''
    );
    expect(resizeCallbacks.size).toBe(0);
  });

  it('starts at the bottom when the banner was previously dismissed and positions WhatsApp above the bar', async () => {
    localStorage.setItem('rendasua_app_banner_dismissed', '1');
    jest.useFakeTimers();
    renderControls();
    scrollTo(600);
    expect(
      screen.queryByRole('banner', { name: 'App download banner' })
    ).toBeNull();
    expect(rootStyle().getPropertyValue('--app-download-banner-height')).toBe(
      ''
    );
    expect(rootStyle().getPropertyValue('--for-business-whatsapp-bottom')).toBe(
      '88px'
    );

    await act(async () => {
      jest.advanceTimersByTime(4500);
    });
    const whatsapp = await screen.findByTestId('whatsapp');
    expect(whatsapp.getAttribute('data-bottom')).toBe(
      'max(92px, var(--for-business-whatsapp-bottom, 0px))'
    );
    expect(bar().getAttribute('aria-hidden')).toBe('false');

    scrollTo(0);
    expect(bar().getAttribute('aria-hidden')).toBe('true');
    expect(rootStyle().getPropertyValue('--for-business-whatsapp-bottom')).toBe(
      ''
    );
  });
});
