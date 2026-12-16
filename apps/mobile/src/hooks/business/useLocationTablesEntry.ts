import { useEffect, useState } from 'react';
import { gql } from '@apollo/client';
import { getClient } from '../../services/apolloClient';
import { locationTablesCache } from './useLocationTables';

/** Cooked food sold here? (idx_business_inventory_location, limit 1) */
const COOKED_FOOD_AT_LOCATION = gql`
  query LocationSellsCookedFood($locationId: uuid!) {
    business_inventory(
      where: { business_location_id: { _eq: $locationId }, item: { is_cooked_food: { _eq: true } } }
      limit: 1
    ) {
      id
    }
  }
`;

/** Active table count for the entry label (business_location_tables_location_sort_idx). */
const ACTIVE_TABLE_IDS = gql`
  query LocationActiveTableIds($locationId: uuid!) {
    business_location_tables(
      where: { business_location_id: { _eq: $locationId }, archived_at: { _is_null: true } }
    ) {
      id
    }
  }
`;

const sellsFood = new Map<string, boolean>();

/**
 * The "Tables" entry on a location: shown only where cooked food is sold,
 * with the active table count (null while unknown). Reuses the tables cache
 * when the Tables screen or a confirm sheet already loaded the list.
 */
export function useLocationTablesEntry(locationId: string | null | undefined): {
  show: boolean;
  count: number | null;
} {
  const id = locationId ?? null;
  const [show, setShow] = useState<boolean>(() => (id ? sellsFood.get(id) === true : false));
  const [count, setCount] = useState<number | null>(() =>
    id ? (locationTablesCache.get(id)?.length ?? null) : null
  );

  useEffect(() => {
    if (!id) return;
    let alive = true;
    const client = getClient();
    const known = sellsFood.get(id);
    const food =
      known !== undefined
        ? Promise.resolve(known)
        : client
            .query<{ business_inventory: { id: string }[] }>({
              query: COOKED_FOOD_AT_LOCATION,
              variables: { locationId: id },
              fetchPolicy: 'network-only',
            })
            .then((res) => {
              const yes = (res.data?.business_inventory?.length ?? 0) > 0;
              sellsFood.set(id, yes);
              return yes;
            })
            .catch(() => false);
    void food.then((yes) => {
      if (!alive) return;
      setShow(yes);
      if (!yes) return;
      const cached = locationTablesCache.get(id);
      if (cached) {
        setCount(cached.length);
        return;
      }
      client
        .query<{ business_location_tables: { id: string }[] }>({
          query: ACTIVE_TABLE_IDS,
          variables: { locationId: id },
          fetchPolicy: 'network-only',
        })
        .then((res) => alive && setCount(res.data?.business_location_tables?.length ?? 0))
        .catch(() => undefined);
    });
    const unsubscribe = locationTablesCache.subscribe(id, () =>
      setCount(locationTablesCache.get(id)?.length ?? null)
    );
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [id]);

  return { show, count };
}
