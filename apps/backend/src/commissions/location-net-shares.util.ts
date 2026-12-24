import { fromMinor, toMinor } from './money-rounding';

export type LocationMerchantRow = {
  merchant: number;
  locationId: string | null;
};

export type LocationNetShare = {
  locationId: string | null;
  amount: number;
};

/** Split the saved business net across store locations by merchant line totals. */
export function splitBusinessNetByLocation(
  rows: LocationMerchantRow[],
  businessNet: number,
  fallbackLocationId: string | null,
  currency: string | null | undefined
): LocationNetShare[] {
  const totals = merchantByLocation(rows, fallbackLocationId);
  if (totals.size <= 1) {
    return [{ locationId: fallbackLocationId, amount: businessNet }];
  }
  return prorateLocationShares(totals, businessNet, currency);
}

function merchantByLocation(
  rows: LocationMerchantRow[],
  fallbackLocationId: string | null
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const locationId = row.locationId || fallbackLocationId;
    if (!locationId) continue;
    totals.set(locationId, (totals.get(locationId) ?? 0) + Math.max(0, row.merchant));
  }
  return totals;
}

function prorateLocationShares(
  totals: Map<string, number>,
  businessNet: number,
  currency: string | null | undefined
): LocationNetShare[] {
  const merchantTotal = [...totals.values()].reduce((sum, n) => sum + n, 0);
  const netMinor = toMinor(businessNet, currency);
  const entries = [...totals.entries()];
  let allocated = 0;
  return entries.map(([locationId, merchant], index) => {
    const last = index === entries.length - 1;
    const shareMinor = last
      ? netMinor - allocated
      : merchantTotal > 0
        ? Math.round((netMinor * merchant) / merchantTotal)
        : 0;
    allocated += shareMinor;
    return { locationId, amount: fromMinor(shareMinor, currency) };
  });
}
