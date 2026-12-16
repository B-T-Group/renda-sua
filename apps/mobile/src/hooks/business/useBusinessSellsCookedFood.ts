import { useEffect, useState } from 'react';
import { gql } from '@apollo/client';
import { getClient } from '../../services/apolloClient';

/**
 * Does this business already have a cooked-food item? One row at most
 * (idx_items_business_id, limit 1). Business-role permission already limits
 * items to the merchant's own business.
 */
const BUSINESS_SELLS_COOKED_FOOD = gql`
  query BusinessSellsCookedFood($businessId: uuid!) {
    items(
      where: { business_id: { _eq: $businessId }, is_cooked_food: { _eq: true } }
      limit: 1
    ) {
      id
    }
  }
`;

/** Per session: asked at most once per business. */
const sellsCookedFood = new Map<string, boolean>();

/**
 * Presets the "cooked food" switch on the add-item first step. False while unknown
 * or on error (the switch then simply starts off). Pass undefined to skip the lookup.
 */
export function useBusinessSellsCookedFood(
  businessId: string | null | undefined
): boolean {
  const id = businessId ?? null;
  const [sells, setSells] = useState<boolean>(() =>
    id ? sellsCookedFood.get(id) === true : false
  );

  useEffect(() => {
    if (!id) return;
    const known = sellsCookedFood.get(id);
    if (known !== undefined) {
      setSells(known);
      return;
    }
    let alive = true;
    getClient()
      .query<{ items: { id: string }[] }>({
        query: BUSINESS_SELLS_COOKED_FOOD,
        variables: { businessId: id },
        fetchPolicy: 'network-only',
      })
      .then((res) => {
        const yes = (res.data?.items?.length ?? 0) > 0;
        sellsCookedFood.set(id, yes);
        if (alive) setSells(yes);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id]);

  return sells;
}
