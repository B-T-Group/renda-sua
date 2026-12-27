import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { agentApi } from '../../services/agentApi';
import { businessApi } from '../../services/businessApi';
import type { AccountInfoRow } from '../../types/accountWallet';
import type { LocationAccountSummary } from '../../types/business/locations';
import type { LocationAggregate } from '../../types/business/locationAggregates';
import {
  buildLocationOverviews,
  type LocationOverview,
} from '../../utils/businessLocationStats';
import { shareInflight } from '../../utils/dashboardDataCache';
import { fetchBusinessLocations } from './useBusinessLocationsList';
import {
  getLocationPricingRevision,
  onLocationPricingChanged,
  reconcileLocationPricing,
} from '../../utils/locationsListCache';

function accountFor(
  accounts: AccountInfoRow[],
  locationId: string
): LocationAccountSummary | null {
  const row = accounts.find((a) => a.business_location_id === locationId);
  if (!row) return null;
  return {
    currency: row.currency,
    available_balance: row.available_balance,
    total_balance: row.total_balance,
    withheld_balance: row.withheld_balance,
  };
}

/**
 * Locations with their stats and wallet. Reloads each time the screen is
 * focused. Stats failures never hide the locations: cards just show no stats.
 */
export function useBusinessLocationOverviews(enabled = true) {
  const [overviews, setOverviews] = useState<LocationOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statsFailed, setStatsFailed] = useState(false);

  const load = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError(null);
    const revision = getLocationPricingRevision();
    try {
      const [locations, statsRes, accRes] = await Promise.all([
        shareInflight('locations:list', fetchBusinessLocations),
        businessApi.dashboard.getLocationAggregates().catch(() => null),
        agentApi.accounts.getInfo().catch(() => null),
      ]);
      const aggregates: LocationAggregate[] = statsRes?.success
        ? (statsRes.data?.locations ?? [])
        : [];
      const accounts: AccountInfoRow[] =
        accRes?.success && accRes.data?.accounts ? accRes.data.accounts : [];
      setStatsFailed(!statsRes?.success);
      setOverviews(
        buildLocationOverviews(reconcileLocationPricing(locations, revision), aggregates, (id) => accountFor(accounts, id))
      );
      setLoaded(true);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load locations');
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(
    () =>
      onLocationPricingChanged((change) => {
        setOverviews((prev) =>
          prev.map((row) =>
            row.location.id === change.locationId
              ? { ...row, location: { ...row.location, commission_pricing_mode: change.mode } }
              : row
          )
        );
      }),
    []
  );

  return { overviews, loading, loaded, error, statsFailed, refresh: load };
}
