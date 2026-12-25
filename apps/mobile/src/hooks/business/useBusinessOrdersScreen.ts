import { useCallback, useEffect, useMemo } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useOrdersApi } from '../../contexts/OrdersApiContext';
import { ClosedOrdersSection } from '../../stores/ClosedOrdersSection';
import type { OrdersFeed } from '../../stores/OrdersFeed';
import { createActiveOrdersFeed, createCashOrdersFeed } from '../../stores/ordersFeeds';
import { useStore } from '../../stores/RootStore';
import type { BusinessOrderFilters } from '../../types/business/orders';
import { OrdersServerSearch } from '../../utils/OrdersServerSearch';
import { CLOSED_ORDER_GROUPS, closedGroupFilter, type ClosedOrderGroup } from '../../utils/orderListGrouping';
import { CLOSED_ORDERS_PAGE_SIZE } from '../../utils/ordersPageQuery';

export type ClosedSections = Record<ClosedOrderGroup, ClosedOrdersSection>;

/**
 * Everything the business Orders screen reads, loaded only when it is needed:
 * - active orders + counts, from a feed (the shared owner feed, or a scoped one
 *   for a single location, a delegate or the cash view);
 * - completed / cancelled / failed orders, one page each, only once opened;
 * - the cash-reconciliation orders, only while the Issues chip is showing;
 * - a server search for 3+ characters, debounced, for orders that are not loaded.
 */
export function useBusinessOrdersScreen(options: {
  cashMode: boolean;
  locationId?: string;
  /** The Issues chip is selected: failed and cash-exception orders belong in the list. */
  issuesSelected: boolean;
}) {
  const { cashMode, issuesSelected } = options;
  const locationId = options.locationId?.trim() || undefined;
  const ordersApi = useOrdersApi();
  const { activeOrders, cashOrders, incomingOrder } = useStore();
  const isFocused = useIsFocused();
  const owner = ordersApi.mode === 'owner';
  /** Whole-business owner view: reads the feed that the tab badge and Home share. */
  const shared = owner && !locationId && !cashMode;
  const scope = useMemo<Pick<BusinessOrderFilters, 'business_location_id'> | undefined>(
    () => (locationId ? { business_location_id: locationId } : undefined),
    [locationId]
  );
  const scopeKey = `${ordersApi.mode}|${locationId ?? ''}|${cashMode ? 'cash' : ''}`;

  const feeds = useMemo<{ active: OrdersFeed; cash: OrdersFeed | null; own: boolean }>(() => {
    if (shared) return { active: activeOrders, cash: cashOrders, own: false };
    if (cashMode) {
      return { active: createCashOrdersFeed(ordersApi, scope), cash: null, own: true };
    }
    return {
      active: createActiveOrdersFeed(ordersApi, scope),
      // Delegates cannot reconcile cash, and their list ignores that filter.
      cash: owner ? createCashOrdersFeed(ordersApi, scope) : null,
      own: true,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scopeKey covers mode, location and cash view
  }, [shared, activeOrders, cashOrders, scopeKey]);

  // A feed made for this screen listens to live events itself.
  useEffect(() => {
    if (!feeds.own) return undefined;
    const disposers = [feeds.active.attach(incomingOrder), feeds.cash?.attach(incomingOrder)];
    return () => disposers.forEach((dispose) => dispose?.());
  }, [feeds, incomingOrder]);

  // Read the feed while the screen is in front; counts only outside the cash view.
  useEffect(() => {
    if (!isFocused) return undefined;
    const release = feeds.active.retain({ summary: !cashMode });
    void feeds.active.ensureFresh();
    return release;
  }, [feeds, isFocused, cashMode]);

  // The cash-exception orders are only needed for the Issues chip.
  useEffect(() => {
    if (!isFocused || !issuesSelected || !feeds.cash) return undefined;
    const feed = feeds.cash;
    const release = feed.retain();
    void feed.ensureFresh();
    return release;
  }, [feeds, isFocused, issuesSelected]);

  useEffect(() => {
    if (!isFocused) return undefined;
    const onAppState = (state: AppStateStatus) => {
      if (state !== 'active') return;
      void feeds.active.ensureFresh();
      if (issuesSelected) void feeds.cash?.ensureFresh();
    };
    const sub = AppState.addEventListener('change', onAppState);
    return () => sub.remove();
  }, [feeds, isFocused, issuesSelected]);

  const sections = useMemo<ClosedSections | null>(() => {
    if (cashMode) return null;
    const make = (group: ClosedOrderGroup) =>
      new ClosedOrdersSection({
        fetchPage: ({ cursor, pageSize }) =>
          ordersApi.listPage(
            { ...(scope ?? {}), ...closedGroupFilter(group) },
            { cursor, pageSize }
          ),
      });
    return Object.fromEntries(
      CLOSED_ORDER_GROUPS.map((group) => [group, make(group)])
    ) as ClosedSections;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scopeKey covers mode, location and cash view
  }, [scopeKey, ordersApi, scope]);

  // Failed orders belong under the Issues chip: keep that section open while it shows.
  useEffect(() => {
    if (!sections) return undefined;
    sections.failed.setPinned(issuesSelected);
    return () => sections.failed.setPinned(false);
  }, [sections, issuesSelected]);

  // The same debounced refresh that updates the counts decides which open sections reload.
  const summary = feeds.active.summary;
  useEffect(() => {
    if (!sections || !summary) return;
    for (const group of CLOSED_ORDER_GROUPS) sections[group].notifyCount(summary[group]);
  }, [sections, summary]);

  const search = useMemo(
    () =>
      cashMode
        ? null
        : new OrdersServerSearch({
            search: async (term, signal) =>
              (
                await ordersApi.listPage(
                  { ...(scope ?? {}), search: term },
                  { pageSize: CLOSED_ORDERS_PAGE_SIZE, signal }
                )
              ).orders,
          }),
    [cashMode, ordersApi, scope]
  );
  useEffect(() => () => search?.dispose(), [search]);

  const refresh = useCallback(async () => {
    const jobs: Array<Promise<void>> = [feeds.active.refresh()];
    if (issuesSelected && feeds.cash) jobs.push(feeds.cash.refresh());
    if (sections) {
      for (const group of CLOSED_ORDER_GROUPS) jobs.push(sections[group].refreshIfOpen());
    }
    await Promise.all(jobs);
  }, [feeds, sections, issuesSelected]);

  /**
   * A row action finished: coalesces with the live-update event that follows it.
   * Returns the refresh promise so blocking loaders can stay up until the list is fresh.
   */
  const onOrderMutated = useCallback(() => refresh(), [refresh]);

  return { feeds, sections, search, refresh, onOrderMutated };
}
