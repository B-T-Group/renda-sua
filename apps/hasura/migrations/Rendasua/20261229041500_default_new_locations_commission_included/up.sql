-- New business locations default to commission included in the listed price
-- (Samuel, 2026-12-28). Default only: existing locations keep their current
-- commission_pricing_mode; existing stores are migrated separately by a data change.
-- orders.commission_pricing_mode (checkout snapshot) is intentionally unchanged.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.business_locations
  ALTER COLUMN commission_pricing_mode SET DEFAULT 'included_in_price';

COMMENT ON COLUMN public.business_locations.commission_pricing_mode IS
  'How Rendasua item commission is priced for this location: included_in_price (default for new locations, buyer pays listed; commission deducted from merchant payout) or added_to_price (buyer pays listed + commission).';
