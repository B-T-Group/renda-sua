-- Store pickup / eat-in buyer price (order-type commissions, Samuel 2026-12-13).
--
-- Pickup and eat-in orders pay a fixed 6 % item commission for every plan and country
-- (PICKUP_COMMISSION_PERCENT in apps/backend/src/commissions/business-account-type.ts);
-- delivery and shipping keep rendasua_item_commission_bps. order-pricing-sql-parity.spec.ts
-- keeps the constant below equal to the code constant.
--
-- Additive: two functions and the Hasura computed field business_inventory.client_pickup_price.
-- Nothing is stored, so no trigger, refresh or index: business_inventory.buyer_price (and its
-- browse price filter) stays the DELIVERY buyer price.

CREATE OR REPLACE FUNCTION public.rendasua_pickup_commission_bps()
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$ SELECT 600 $$;

COMMENT ON FUNCTION public.rendasua_pickup_commission_bps() IS
  'Item commission for store pickup / eat-in orders in basis points. MIRRORS PICKUP_COMMISSION_PERCENT (business-account-type.ts).';

CREATE OR REPLACE FUNCTION public.business_inventory_client_pickup_price(
  business_inventory_row public.business_inventory
)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT public.rendasua_client_price(
    business_inventory_row.selling_price,
    public.rendasua_pickup_commission_bps(),
    (SELECT i.currency FROM public.items i WHERE i.id = business_inventory_row.item_id)
  );
$$;

COMMENT ON FUNCTION public.business_inventory_client_pickup_price(public.business_inventory) IS
  'Hasura computed field client_pickup_price: buyer price for store pickup / eat-in = selling_price (merchant price) + the pickup commission.';
