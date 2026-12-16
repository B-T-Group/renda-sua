import { useEffect, useState } from 'react';
import { fetchReelsFeedPresence } from '../services/reelsApi';

const CACHE_TTL_MS = 5 * 60 * 1000;

type CacheEntry = { hasContent: boolean; expiresAt: number };

const presenceCache = new Map<string, CacheEntry>();

function readCache(country: string): boolean | null {
  const entry = presenceCache.get(country);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    presenceCache.delete(country);
    return null;
  }
  return entry.hasContent;
}

function writeCache(country: string, hasContent: boolean): void {
  presenceCache.set(country, {
    hasContent,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

/** Clears the in-memory presence cache (tests / forced refresh). */
export function clearReelsMarketPresenceCache(): void {
  presenceCache.clear();
}

/**
 * Cheap session-cached check for whether the shopper's market has any
 * feed-eligible reels. Home uses this to show the Watch entry without
 * loading a full feed page.
 */
export function useReelsMarketPresence(
  country: string | undefined,
  enabled = true
): { hasContent: boolean; loading: boolean } {
  const code = country?.trim().toUpperCase() || '';
  const cached = code ? readCache(code) : null;
  const [hasContent, setHasContent] = useState(cached === true);
  const [loading, setLoading] = useState(enabled && !!code && cached === null);

  useEffect(() => {
    if (!enabled || !code) {
      setHasContent(false);
      setLoading(false);
      return;
    }
    const hit = readCache(code);
    if (hit !== null) {
      setHasContent(hit);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void fetchReelsFeedPresence(code)
      .then((res) => {
        if (cancelled) return;
        writeCache(code, res.hasContent);
        setHasContent(res.hasContent);
      })
      .catch(() => {
        if (cancelled) return;
        setHasContent(false);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [code, enabled]);

  return { hasContent, loading };
}
