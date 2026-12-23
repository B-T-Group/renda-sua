import { useCallback, useEffect, useReducer } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { reaction } from 'mobx';
import type { OrdersFeed } from '../../stores/OrdersFeed';

/** Re-renders the caller when the feed's data changes (for components that are not MobX observers). */
export function useOrdersFeedSnapshot(feed: OrdersFeed): void {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    rerender();
    return reaction(
      () => [feed.orders, feed.summary, feed.loaded, feed.loading, feed.error],
      () => rerender()
    );
  }, [feed, rerender]);
}

/**
 * Keeps a shared OrdersFeed alive for as long as the caller is mounted, asks it
 * for fresh data on focus and when the app returns to the foreground (both are
 * no-ops while the data is young, and concurrent callers share one request).
 */
export function useRetainedOrdersFeed(
  feed: OrdersFeed,
  options: { enabled?: boolean; summary?: boolean } = {}
): void {
  const { enabled = true, summary = false } = options;

  useEffect(() => {
    if (!enabled) return undefined;
    return feed.retain({ summary });
  }, [feed, enabled, summary]);

  useFocusEffect(
    useCallback(() => {
      if (enabled) void feed.ensureFresh();
    }, [feed, enabled])
  );

  useEffect(() => {
    if (!enabled) return undefined;
    const onAppState = (state: AppStateStatus) => {
      if (state === 'active') void feed.ensureFresh();
    };
    const sub = AppState.addEventListener('change', onAppState);
    return () => sub.remove();
  }, [feed, enabled]);
}
