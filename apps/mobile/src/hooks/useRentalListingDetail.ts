import { useCallback, useEffect, useRef, useState } from 'react';
import { getBookedWindows, getListing } from '../services/rentalsApi';
import { useStore } from '../stores/RootStore';
import type { RentalListingRow, RentalTakenWindow } from '../types/rentals';
import type { ListingBuffers } from '../utils/rentals/rentalBuffers';
import { useRentalCatalogGeoParams } from './useRentalCatalogGeoParams';

export function useRentalListingDetail(listingId: string | undefined, loadAvailabilityOnOpen = true) {
  const { auth } = useStore();
  const geo = useRentalCatalogGeoParams();
  const [listing, setListing] = useState<RentalListingRow | null>(null);
  const [bookedWindows, setBookedWindows] = useState<RentalTakenWindow[]>([]);
  const [buffers, setBuffers] = useState<ListingBuffers | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [availabilityError, setAvailabilityError] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (id: string) => {
      if (!geo.ready) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);
      try {
        const opts = {
          withAuth: auth.isAuthenticated,
          signal: controller.signal,
        };
        const geoParams = {
          ...(geo.country_code ? { country_code: geo.country_code } : {}),
          ...(geo.state ? { state: geo.state } : {}),
        };
        const row = await getListing(id, geoParams, opts);
        if (controller.signal.aborted) return;
        setListing(row);
        setError(row ? null : 'Listing not found');
        if (loadAvailabilityOnOpen) await loadAvailability(id, geoParams, opts, controller);
      } catch (e: unknown) {
        if (controller.signal.aborted) return;
        if (e instanceof Error && e.name === 'AbortError') return;
        setError(e instanceof Error ? e.message : 'Failed to load listing');
        setListing(null);
        setBookedWindows([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [auth.isAuthenticated, geo.ready, geo.country_code, geo.state, loadAvailabilityOnOpen]
  );

  const loadAvailability = async (
    id: string,
    geoParams: { country_code?: string; state?: string },
    opts: { withAuth: boolean; signal: AbortSignal },
    controller: AbortController
  ) => {
    try {
      const availability = await getBookedWindows(id, geoParams, opts);
      if (controller.signal.aborted) return;
      setBookedWindows(availability.windows);
      setBuffers(availability.buffers);
      setAvailabilityError(false);
    } catch (e: unknown) {
      if (controller.signal.aborted) return;
      if (e instanceof Error && e.name === 'AbortError') return;
      setBookedWindows([]);
      setBuffers(null);
      setAvailabilityError(true);
    }
  };

  useEffect(() => {
    if (!listingId?.trim()) {
      setListing(null);
      setBookedWindows([]);
      setLoading(false);
      setError('Missing listing');
      return;
    }
    if (!geo.ready) {
      setLoading(true);
      return;
    }
    void load(listingId.trim());
    return () => {
      abortRef.current?.abort();
    };
  }, [listingId, load, geo.ready]);

  const refetch = useCallback(async () => {
    if (listingId?.trim()) await load(listingId.trim());
  }, [listingId, load]);

  return { listing, bookedWindows, buffers, loading, error, availabilityError, refetch };
}
