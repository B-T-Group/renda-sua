import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { agentApi } from '../../services/agentApi';
import { businessApi } from '../../services/businessApi';
import type { AccountInfoRow } from '../../types/accountWallet';
import type { BusinessLocation, LocationAccountSummary } from '../../types/business/locations';
import type { LocationAggregate } from '../../types/business/locationAggregates';
import {
  buildLocationOverviews,
  type LocationOverview,
} from '../../utils/businessLocationStats';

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
export function useBusinessLocationOverviews() {
  const [overviews, setOverviews] = useState<LocationOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statsFailed, setStatsFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [locRes, statsRes, accRes] = await Promise.all([
        businessApi.locations.list(),
        businessApi.dashboard.getLocationAggregates().catch(() => null),
        agentApi.accounts.getInfo().catch(() => null),
      ]);
      const locations: BusinessLocation[] = locRes.success
        ? (locRes.data.business_locations ?? [])
        : [];
      const aggregates: LocationAggregate[] = statsRes?.success
        ? (statsRes.data?.locations ?? [])
        : [];
      const accounts: AccountInfoRow[] =
        accRes?.success && accRes.data?.accounts ? accRes.data.accounts : [];
      setStatsFailed(!statsRes?.success);
      setOverviews(
        buildLocationOverviews(locations, aggregates, (id) => accountFor(accounts, id))
      );
      setLoaded(true);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load locations');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  return { overviews, loading, loaded, error, statsFailed, refresh: load };
}
