import { useCallback, useEffect, useState } from 'react';
import { readBootstrapCountryCode } from '../utils/marketStorage';
import { DEFAULT_MARKET_CODE } from '../types/market';
import { waitForCountryDetection } from '../utils/countryDetectionReady';
import { useApiClient } from './useApiClient';

export type ClientFlagKey =
  | 'reels_enabled'
  | 'reels_comments_enabled'
  | 'reels_merchant_allowlist_only'
  | 'floating_nav_enabled'
  | 'reorder_v1'
  | 'auth_web_inapp_gates'
  | 'auth_gate_ul_fallback'
  | 'catalog_experience_v1'
  | 'assistant_launcher_v1'
  | 'assistant_shopping_v1'
  | 'assistant_rentals_enabled'
  | 'rentals_card_charge_at_pickup_enabled'
  | 'restock_alerts_v1'
  | 'discovery_sort_v1'
  | 'agent_contract_required'
  | 'rentals_search_first_enabled'
  | 'rentals_my_rentals_entry_enabled'
  | 'rentals_client_tab_enabled'
  | 'rentals_not_received_report_enabled'
  | 'rentals_renter_return_report_enabled'
  | 'rentals_card_window_guard_enabled'
  | 'rentals_pickup_photo_rules_enabled'
  | 'rentals_inspection_confirmations_enabled'
  | 'rentals_inspection_optin_enabled'
  | 'rentals_pickup_decline_enabled'
  | 'rentals_default_list_enabled'
  | 'rentals_modify_request_enabled'
  | 'rentals_dashboard_requests_enabled'
  | 'ai_background_removal_enabled'
  | 'rentals_v1_pilot_enabled'
  | 'rentals_stripe_v1_enabled';

export type ClientFlags = Record<ClientFlagKey, boolean>;

const DEFAULT_FLAGS: ClientFlags = {
  reels_enabled: false,
  reels_comments_enabled: false,
  reels_merchant_allowlist_only: false,
  floating_nav_enabled: false,
  reorder_v1: false,
  auth_web_inapp_gates: false,
  /** #338 soak: Universal Login link inside the gate; only rendered where the gate is on. */
  auth_gate_ul_fallback: true,
  catalog_experience_v1: false,
  assistant_launcher_v1: false,
  assistant_shopping_v1: false,
  assistant_rentals_enabled: false,
  rentals_card_charge_at_pickup_enabled: false,
  restock_alerts_v1: false,
  discovery_sort_v1: false,
  agent_contract_required: true,
  rentals_search_first_enabled: false,
  /** My rentals header on the mobile search-first landing. Off until a config row turns it on. */
  rentals_my_rentals_entry_enabled: false,
  /** Client Rentals tab on the sticky nav. Off until a config row turns it on. */
  rentals_client_tab_enabled: false,
  /** Renter report that the item was not received. Off until a config row turns it on. */
  rentals_not_received_report_enabled: false,
  /** Renter "I've returned it" report. Off until a config row turns it on. */
  rentals_renter_return_report_enabled: false,
  /** Card date guard. Off until a config row turns it on. No NODE_ENV override. */
  rentals_card_window_guard_enabled: false,
  /** Pickup-day camera and last-return guide. Off until a config row turns it on. */
  rentals_pickup_photo_rules_enabled: false,
  /** Inspection confirmation screens. Off until a config row turns it on. No NODE_ENV override. */
  rentals_inspection_confirmations_enabled: false,
  /** Per-item inspection opt-in. Off until a config row turns it on. No NODE_ENV override. */
  rentals_inspection_optin_enabled: false,
  /** Renter decline at pickup. Off until a config row turns it on. No NODE_ENV override. */
  rentals_pickup_decline_enabled: false,
  /** Default rental list. Off until a config row turns it on. No NODE_ENV override. */
  rentals_default_list_enabled: false,
  /** Renter edits of a Requested rental. Off until a config row turns it on. */
  rentals_modify_request_enabled: false,
  /** Business home rental requests and the 24h auto-decline. Off until a config row turns it on. */
  rentals_dashboard_requests_enabled: false,
  /** Photo background removal. Off until the global config row is turned on by hand. */
  ai_background_removal_enabled: false,
  /** Rentals v1 pilot. Off until the config row is loaded. */
  rentals_v1_pilot_enabled: false,
  /** New Stripe rental requests. Off until capture and payout are proven. */
  rentals_stripe_v1_enabled: false,
};

/**
 * Every consumer shares one request per country (there are several on most pages:
 * app shell, auth gate, funnel tracking, items …). A response is reused for this
 * long, so a remount reads it synchronously instead of refetching.
 */
export const CLIENT_FLAGS_CACHE_TTL_MS = 60_000;
/**
 * `loaded` turns true after this long even when the request hasn't settled, so UI
 * that waits for flags (the D2 WhatsApp swap, the header assistant slot) falls back
 * to the defaults instead of waiting for the 30 s axios timeout.
 */
export const CLIENT_FLAGS_WAIT_MS = 3000;

const resolvedFlags = new Map<string, { at: number; flags: ClientFlags }>();
const inflightFlags = new Map<string, Promise<ClientFlags>>();

function clientFlagsPath(): string {
  // Use the same default market that MarketProvider stores on a first visit,
  // so consumers mounting before and after market hydration share one request.
  let country: string | null = null;
  try {
    country = readBootstrapCountryCode();
  } catch {
    // Storage can be unavailable in private browsing.
  }
  return `/app-config/client-flags?country=${encodeURIComponent(
    (country || DEFAULT_MARKET_CODE).toUpperCase()
  )}`;
}

function cachedClientFlags(path: string): ClientFlags | null {
  const hit = resolvedFlags.get(path);
  if (!hit || Date.now() - hit.at > CLIENT_FLAGS_CACHE_TTL_MS) return null;
  return hit.flags;
}

function fetchClientFlags(
  apiClient: ReturnType<typeof useApiClient>,
  path: string
): Promise<ClientFlags> {
  const pending = inflightFlags.get(path);
  if (pending) return pending;
  const request = apiClient
    .get<{ success: boolean; data: ClientFlags }>(path)
    .then((res) => {
      const flags = { ...DEFAULT_FLAGS, ...(res.data?.data ?? {}) };
      resolvedFlags.set(path, { at: Date.now(), flags });
      return flags;
    })
    .finally(() => {
      inflightFlags.delete(path);
    });
  inflightFlags.set(path, request);
  return request;
}

/** Test helper: forget cached and in-flight flag responses. */
export function __resetClientFlagsCache(): void {
  resolvedFlags.clear();
  inflightFlags.clear();
}

type FlagsState = { flags: ClientFlags; settled: boolean };

export function useClientFlags() {
  const apiClient = useApiClient();
  const [state, setState] = useState<FlagsState>(() => {
    const cached = cachedClientFlags(clientFlagsPath());
    return cached
      ? { flags: cached, settled: true }
      : { flags: DEFAULT_FLAGS, settled: false };
  });
  const [waitExpired, setWaitExpired] = useState(false);

  useEffect(() => {
    if (!apiClient) return;
    let cancelled = false;
    const apply = (flags: ClientFlags) => {
      if (cancelled) return;
      setState((prev) =>
        prev.settled && prev.flags === flags ? prev : { flags, settled: true }
      );
    };
    const load = () => {
      if (cancelled) return;
      const path = clientFlagsPath();
      const cached = cachedClientFlags(path);
      if (cached) {
        apply(cached);
      } else {
        // A failure keeps the defaults (and is not cached, so the next mount retries).
        fetchClientFlags(apiClient, path).then(apply, () =>
          apply(DEFAULT_FLAGS)
        );
      }
    };
    // On a first visit, wait briefly for IP detection even if MarketProvider
    // has already stored its default market.
    const pending = waitForCountryDetection();
    if (pending) {
      void pending.then(load);
    } else {
      load();
    }
    return () => {
      cancelled = true;
    };
  }, [apiClient]);

  useEffect(() => {
    if (state.settled) return undefined;
    const timer = setTimeout(() => setWaitExpired(true), CLIENT_FLAGS_WAIT_MS);
    return () => clearTimeout(timer);
  }, [state.settled]);

  return {
    flags: state.flags,
    /**
     * True once the flags call settled (failure keeps the defaults) or the
     * `CLIENT_FLAGS_WAIT_MS` budget ran out; a late response still updates `flags`.
     */
    loaded: state.settled || waitExpired,
  };
}

export function useReorderOrder() {
  const apiClient = useApiClient();
  const [loading, setLoading] = useState(false);

  const reorder = useCallback(
    async (orderId: string) => {
      if (!apiClient) throw new Error('API client unavailable');
      setLoading(true);
      try {
        const res = await apiClient.post(`/orders/${orderId}/reorder`);
        return res.data;
      } finally {
        setLoading(false);
      }
    },
    [apiClient]
  );

  return { reorder, loading };
}
