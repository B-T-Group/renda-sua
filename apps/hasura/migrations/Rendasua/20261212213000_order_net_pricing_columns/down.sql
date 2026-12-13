DROP FUNCTION IF EXISTS public.business_inventory_client_price(public.business_inventory);
DROP FUNCTION IF EXISTS public.business_inventory_commission_bps(public.business_inventory);
DROP FUNCTION IF EXISTS public.rendasua_client_price(numeric, integer, text);
DROP FUNCTION IF EXISTS public.rendasua_commission_minor(numeric, integer);
DROP FUNCTION IF EXISTS public.rendasua_commission_formula();
DROP FUNCTION IF EXISTS public.rendasua_item_commission_bps(uuid);
DROP INDEX IF EXISTS public.idx_commission_payouts_order_recipient_type;
DROP TABLE IF EXISTS public.order_refund_clawbacks;
ALTER TABLE public.order_items
  DROP COLUMN IF EXISTS commission_tax_amount,
  DROP COLUMN IF EXISTS commission_amount,
  DROP COLUMN IF EXISTS merchant_unit_price;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_commission_rate_bps_check;
ALTER TABLE public.orders
  DROP COLUMN IF EXISTS business_net_total,
  DROP COLUMN IF EXISTS client_charged_total,
  DROP COLUMN IF EXISTS service_fee_tax_amount,
  DROP COLUMN IF EXISTS commission_tax_amount,
  DROP COLUMN IF EXISTS item_tax_amount,
  DROP COLUMN IF EXISTS commission_promo_applied,
  DROP COLUMN IF EXISTS commission_amount,
  DROP COLUMN IF EXISTS commission_rate_bps,
  DROP COLUMN IF EXISTS merchant_items_subtotal,
  DROP COLUMN IF EXISTS pricing_version;
