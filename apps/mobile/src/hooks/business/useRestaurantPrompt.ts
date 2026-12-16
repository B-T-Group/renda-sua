import { useCallback, useEffect, useState } from 'react';
import { shouldOfferRestaurantPrompt } from '../../utils/restaurants';
import {
  markRestaurantPromptShown,
  wasRestaurantPromptShown,
} from '../../services/restaurantPromptMemory';
import { useLocationRestaurant } from './useLocationRestaurant';

export type RestaurantPromptState = 'hidden' | 'ask' | 'done' | 'error';

/**
 * After publishing a cooked-food item to a location that is not a restaurant, ask the owner
 * once whether to mark it so it shows in Food. Nothing changes unless they say yes.
 */
export function useRestaurantPrompt(input: {
  locationId?: string;
  isCookedFood: boolean;
  published: boolean;
}) {
  const { locationId, isCookedFood, published } = input;
  const relevant = Boolean(locationId) && published && isCookedFood;
  const location = useLocationRestaurant(locationId, relevant);
  const [alreadyAsked, setAlreadyAsked] = useState<boolean | null>(null);
  const [state, setState] = useState<RestaurantPromptState>('hidden');

  useEffect(() => {
    if (!relevant || !locationId) return;
    let cancelled = false;
    void wasRestaurantPromptShown(locationId).then((asked) => {
      if (!cancelled) setAlreadyAsked(asked);
    });
    return () => {
      cancelled = true;
    };
  }, [locationId, relevant]);

  const offer = shouldOfferRestaurantPrompt({
    published,
    isCookedFood,
    locationIsRestaurant: location.loading ? null : location.settings?.is_restaurant ?? null,
    alreadyAsked: alreadyAsked !== false,
  });

  useEffect(() => {
    if (offer && state === 'hidden' && locationId) {
      setState('ask');
      void markRestaurantPromptShown(locationId);
    }
  }, [locationId, offer, state]);

  const accept = useCallback(async () => {
    const ok = await location.save({ is_restaurant: true });
    setState(ok ? 'done' : 'error');
  }, [location]);

  const dismiss = useCallback(() => setState('hidden'), []);

  return { state, saving: location.saving, accept, dismiss };
}
