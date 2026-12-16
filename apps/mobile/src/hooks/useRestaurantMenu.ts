import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchRestaurantMenu,
  peekRestaurantMenu,
  peekRestaurantRow,
  RestaurantNotFoundError,
} from '../services/restaurantsApi';
import type { RestaurantMenu, RestaurantRow } from '../types/restaurants';

/** Restaurant page: header (instant from the list when seen) and the menu sections. */
export function useRestaurantMenu(
  locationId: string,
  options: { origin?: { lat: number; lng: number } | null; enabled?: boolean } = {}
) {
  const enabled = options.enabled !== false;
  const origin = options.origin ?? null;
  const [menu, setMenu] = useState<RestaurantMenu | null>(() => peekRestaurantMenu(locationId));
  const [loading, setLoading] = useState(menu == null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const generation = useRef(0);

  const load = useCallback(
    async (force: boolean) => {
      if (!enabled || !locationId.trim()) return;
      const gen = ++generation.current;
      const cached = force ? null : peekRestaurantMenu(locationId);
      if (cached) {
        setMenu(cached);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const next = await fetchRestaurantMenu(locationId, {
          origin: origin ? { lat: origin.lat, lng: origin.lng } : null,
          force,
        });
        if (gen !== generation.current) return;
        setMenu(next);
        setNotFound(false);
      } catch (e: unknown) {
        if (gen !== generation.current) return;
        if (e instanceof RestaurantNotFoundError) setNotFound(true);
        else setError(e instanceof Error ? e.message : 'Failed to load menu');
      } finally {
        if (gen === generation.current) setLoading(false);
      }
    },
    // origin is read at request time; a later fix does not refetch the menu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, locationId]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const header: RestaurantRow | null = menu?.restaurant ?? peekRestaurantRow(locationId);

  return {
    menu,
    header,
    loading,
    error,
    notFound,
    refetch: useCallback(() => load(true), [load]),
  };
}
