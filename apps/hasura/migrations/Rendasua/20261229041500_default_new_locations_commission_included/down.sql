SET LOCAL lock_timeout = '5s';

ALTER TABLE public.business_locations
  ALTER COLUMN commission_pricing_mode SET DEFAULT 'added_to_price';

COMMENT ON COLUMN public.business_locations.commission_pricing_mode IS
  'How Rendasua item commission is priced for this location: added_to_price (default, buyer pays listed + commission) or included_in_price (buyer pays listed; commission deducted from merchant payout).';
