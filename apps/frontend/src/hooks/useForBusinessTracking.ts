import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { useMarket } from './useMarket';
import {
  DETECTED_COUNTRY_EVENT,
  DETECTED_COUNTRY_STORAGE_KEY,
} from './useDetectedCountry';
import { readStoredMarket } from '../utils/marketStorage';
import {
  buildBusinessSignupHref,
  buildForBusinessMetadata,
  FOR_BUSINESS_CTA_CLICKED,
  FOR_BUSINESS_PAGE_VIEWED,
  getForBusinessAttribution,
  postForBusinessSiteEvent,
  shouldSendForBusinessPageView,
  trackMetaLead,
} from '../utils/forBusinessTracking';

/** IP detection aborts after 5 s; allow a little slack before giving up. */
export const MARKET_DETECTION_WAIT_MS = 6000;

function readDetectedCountry(): string | null {
  try {
    return window.localStorage.getItem(DETECTED_COUNTRY_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * True once the visitor's market is known rather than the CM default:
 * hydrated, and either a saved market choice, a stored IP detection, a
 * detection event this session, a signed-in user (no IP lookup), or timeout.
 */
export function useForBusinessMarket() {
  const { selectedMarket, hydrated, mode } = useMarket();
  const [detected, setDetected] = useState<boolean>(() => Boolean(readDetectedCountry()));
  const [timedOut, setTimedOut] = useState(false);
  const savedChoice = useMemo(() => {
    const stored = readStoredMarket();
    return Boolean(stored && stored.mode === 'MANUAL');
  }, [hydrated]);

  useEffect(() => {
    const onDetected = () => setDetected(true);
    window.addEventListener(DETECTED_COUNTRY_EVENT, onDetected);
    if (readDetectedCountry()) setDetected(true);
    const id = window.setTimeout(() => setTimedOut(true), MARKET_DETECTION_WAIT_MS);
    return () => {
      window.removeEventListener(DETECTED_COUNTRY_EVENT, onDetected);
      window.clearTimeout(id);
    };
  }, []);

  const resolved =
    hydrated && (mode === 'MANUAL' || savedChoice || detected || timedOut);
  return {
    resolved,
    market: resolved ? selectedMarket : null,
    countryCode: resolved ? selectedMarket?.countryCode ?? null : null,
  };
}

/**
 * Signup link builder + CTA click tracking for /for-business. Safe to call from
 * every CTA: it sends nothing on its own (the page view lives in
 * useForBusinessPageView, called once by the page).
 */
export function useForBusinessTracking() {
  const location = useLocation();
  const { i18n } = useTranslation();
  const { countryCode } = useForBusinessMarket();
  const attribution = useMemo(
    () => getForBusinessAttribution(location.search),
    [location.search]
  );
  const latest = useRef({ attribution, countryCode, language: i18n.language });
  latest.current = { attribution, countryCode, language: i18n.language };

  const signupHref = useCallback(
    (intent?: string) => buildBusinessSignupHref(attribution, intent),
    [attribution]
  );

  const trackCtaClick = useCallback((ctaLocation: string) => {
    const { attribution: attr, countryCode: market, language } = latest.current;
    postForBusinessSiteEvent(
      FOR_BUSINESS_CTA_CLICKED,
      buildForBusinessMetadata({
        attribution: attr,
        locale: language,
        market,
        ctaLocation,
      })
    );
    trackMetaLead(ctaLocation);
  }, []);

  return { signupHref, trackCtaClick };
}

/** Sends `for_business.page_viewed` once per page mount (StrictMode-safe). */
export function useForBusinessPageView() {
  const location = useLocation();
  const { i18n } = useTranslation();
  const { countryCode } = useForBusinessMarket();
  const latest = useRef({ search: location.search, countryCode, language: i18n.language });
  latest.current = { search: location.search, countryCode, language: i18n.language };

  useEffect(() => {
    if (!shouldSendForBusinessPageView()) return;
    const { search, countryCode: market, language } = latest.current;
    postForBusinessSiteEvent(
      FOR_BUSINESS_PAGE_VIEWED,
      buildForBusinessMetadata({
        attribution: getForBusinessAttribution(search),
        referrer: typeof document !== 'undefined' ? document.referrer : null,
        locale: language,
        market,
      })
    );
    // Once per mount; market may still be detecting and is optional metadata.
  }, []);
}
