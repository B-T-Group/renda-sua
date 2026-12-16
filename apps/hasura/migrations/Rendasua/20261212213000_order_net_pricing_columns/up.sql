-- Checkout totals: merchant (net) prices, commission added at checkout, two tax levels.
--
-- Stored selling prices are now the MERCHANT price (without Rendasua's commission).
-- The buyer item price is merchant price + commission, computed server-side.
-- Orders created by the new backend carry pricing_version = 2 and the columns below;
-- legacy orders keep pricing_version = 1 and every new column NULL/0, so settlement,
-- refunds and fees keep their legacy behaviour for them.
--
-- Additive only. Constant defaults are metadata-only on Postgres 11+ (no table rewrite).
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pricing_version smallint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS merchant_items_subtotal numeric(12, 2),
  ADD COLUMN IF NOT EXISTS commission_rate_bps integer,
  ADD COLUMN IF NOT EXISTS commission_amount numeric(12, 2),
  ADD COLUMN IF NOT EXISTS commission_promo_applied boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS item_tax_amount numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commission_tax_amount numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS service_fee_tax_amount numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS client_charged_total numeric(12, 2),
  ADD COLUMN IF NOT EXISTS business_net_total numeric(12, 2);

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_commission_rate_bps_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_commission_rate_bps_check
  CHECK (commission_rate_bps IS NULL OR commission_rate_bps BETWEEN 0 AND 10000) NOT VALID;
ALTER TABLE public.orders VALIDATE CONSTRAINT orders_commission_rate_bps_check;

COMMENT ON COLUMN public.orders.pricing_version IS
  '1 = legacy (listed price included commission, commission carved out at settlement). 2 = merchant price + commission added at checkout; settlement credits business_net_total.';
COMMENT ON COLUMN public.orders.subtotal IS
  'Buyer item subtotal (buyer item prices x qty). For pricing_version 2 = merchant_items_subtotal + commission_amount.';
COMMENT ON COLUMN public.orders.merchant_items_subtotal IS
  'Sum of merchant (net) unit price x qty, after merchant deals. Base of the cancellation / failed-delivery percent fee (v2).';
COMMENT ON COLUMN public.orders.commission_rate_bps IS 'Rendasua item commission rate fixed at checkout, in basis points (1200 = 12%).';
COMMENT ON COLUMN public.orders.commission_amount IS 'Rendasua item commission added to buyer item prices at checkout (0 when the launch promo applied).';
COMMENT ON COLUMN public.orders.commission_promo_applied IS 'Launch-promo 0% commission decided at checkout.';
COMMENT ON COLUMN public.orders.item_tax_amount IS 'Sales tax on merchant item prices. Owed by the business: credited to the business with the merchant items.';
COMMENT ON COLUMN public.orders.commission_tax_amount IS 'Sales tax on the Rendasua commission. Rendasua liability.';
COMMENT ON COLUMN public.orders.service_fee_tax_amount IS 'Sales tax on the Rendasua service fee. Rendasua liability.';
COMMENT ON COLUMN public.orders.client_charged_total IS 'What the client is charged including tax (total_amount + all taxes). total_amount stays the pre-tax ledger.';
COMMENT ON COLUMN public.orders.business_net_total IS 'What settlement credits the business location wallet: merchant_items_subtotal + item_tax_amount.';

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS merchant_unit_price numeric(12, 2),
  ADD COLUMN IF NOT EXISTS commission_amount numeric(12, 2),
  ADD COLUMN IF NOT EXISTS commission_tax_amount numeric(12, 2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.order_items.unit_price IS 'Buyer unit price (merchant_unit_price + commission per unit for pricing_version 2).';
COMMENT ON COLUMN public.order_items.merchant_unit_price IS 'Merchant (net) unit price after merchant deals.';
COMMENT ON COLUMN public.order_items.commission_amount IS 'Rendasua commission on this line (unit commission x qty).';
COMMENT ON COLUMN public.order_items.tax_amount IS 'Sales tax on the merchant part of this line (business-owed item tax).';
COMMENT ON COLUMN public.order_items.commission_tax_amount IS 'Sales tax on the commission part of this line (Rendasua liability).';

-- Refund clawbacks: one row per refund payment, so a replay never debits twice and the
-- cumulative clawback can be capped at what the business was actually credited.
CREATE TABLE IF NOT EXISTS public.order_refund_clawbacks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  reference_id text NOT NULL UNIQUE,
  currency text NOT NULL,
  refund_amount numeric(12, 2) NOT NULL CHECK (refund_amount >= 0),
  business_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (business_amount >= 0),
  commission_reversed_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (commission_reversed_amount >= 0),
  business_shortfall numeric(12, 2) NOT NULL DEFAULT 0 CHECK (business_shortfall >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_refund_clawbacks_order_idx
  ON public.order_refund_clawbacks (order_id);

-- Settlement and clawback read an order's payouts by recipient and type.
CREATE INDEX IF NOT EXISTS idx_commission_payouts_order_recipient_type
  ON public.commission_payouts (order_id, recipient_type, commission_type);

-- Item commission rate for a business, in basis points. MIRRORS
-- apps/backend/src/commissions/business-account-type.ts (getCommissionForBusinessAccountType);
-- business-account-type-sql-parity.spec.ts keeps the two in sync.
CREATE OR REPLACE FUNCTION public.rendasua_item_commission_bps(p_business_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  WITH biz AS (
    SELECT upper(coalesce(b.account_type, 'STANDARD')) AS account_type,
      coalesce(
        (SELECT a.country FROM public.business_locations bl
           JOIN public.addresses a ON a.id = bl.address_id
          WHERE bl.business_id = b.id AND bl.is_active = true AND a.country IS NOT NULL
          ORDER BY bl.is_primary DESC NULLS LAST
          LIMIT 1),
        (SELECT a.country FROM public.business_addresses ba
           JOIN public.addresses a ON a.id = ba.address_id
          WHERE ba.business_id = b.id AND a.country IS NOT NULL
          LIMIT 1)
      ) AS raw_country
    FROM public.businesses b
    WHERE b.id = p_business_id
  ), norm AS (
    SELECT account_type,
      CASE
        WHEN length(trim(raw_country)) = 2 THEN upper(trim(raw_country))
        WHEN upper(trim(raw_country)) IN ('CAMEROON') THEN 'CM'
        WHEN upper(trim(raw_country)) IN ('GABON') THEN 'GA'
        WHEN upper(trim(raw_country)) IN ('TOGO') THEN 'TG'
        WHEN upper(trim(raw_country)) IN ('BENIN') THEN 'BJ'
        WHEN upper(trim(raw_country)) IN ('COTE D''IVOIRE', 'COTE D''IVOIRE (IVORY COAST)', 'IVORY COAST') THEN 'CI'
        WHEN upper(trim(raw_country)) IN ('CONGO', 'REPUBLIC OF THE CONGO', 'REPUBLIC OF CONGO', 'CONGO-BRAZZAVILLE') THEN 'CG'
        WHEN upper(trim(raw_country)) IN ('DEMOCRATIC REPUBLIC OF THE CONGO', 'DEMOCRATIC REPUBLIC OF CONGO', 'DR CONGO', 'DRC', 'RDC', 'RDC CONGO') THEN 'CD'
        WHEN upper(trim(raw_country)) = 'CANADA' THEN 'CA'
        ELSE upper(trim(raw_country))
      END AS country
    FROM biz
  )
  SELECT CASE
    WHEN country IN ('CM', 'GA', 'TG', 'BJ', 'CI', 'CG', 'CD') THEN
      CASE account_type WHEN 'PREMIUM' THEN 1200 WHEN 'ELITE' THEN 1500 ELSE 700 END
    ELSE
      CASE account_type WHEN 'PREMIUM' THEN 1500 WHEN 'ELITE' THEN 2000 ELSE 1200 END
  END
  FROM norm;
$$;

-- SQL mirror of COMMISSION_FORMULA in apps/backend/src/order-pricing/order-pricing.util.ts.
-- 'gross_up': commission = net x r / (1 - r); 'flat': commission = net x r.
-- Change both together (order-pricing-sql-parity.spec.ts checks they match).
CREATE OR REPLACE FUNCTION public.rendasua_commission_formula()
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$ SELECT 'gross_up'::text $$;

-- Commission in minor units for a merchant amount in minor units (half-up).
CREATE OR REPLACE FUNCTION public.rendasua_commission_minor(p_merchant_minor numeric, p_bps integer)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_merchant_minor IS NULL OR p_merchant_minor <= 0 OR coalesce(p_bps, 0) <= 0 THEN 0
    WHEN public.rendasua_commission_formula() = 'gross_up' THEN
      round(p_merchant_minor * least(p_bps, 9999) / (10000.0 - least(p_bps, 9999)))
    ELSE round(p_merchant_minor * p_bps / 10000.0)
  END;
$$;

-- Buyer price = merchant price + commission, rounded to the currency minor unit
-- (XAF/XOF whole units). Same rounding as apps/backend/src/order-pricing/order-pricing.util.ts.
CREATE OR REPLACE FUNCTION public.rendasua_client_price(
  p_merchant_price numeric,
  p_bps integer,
  p_currency text
)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_merchant_price IS NULL THEN NULL
    WHEN upper(coalesce(p_currency, '')) IN ('XAF', 'XOF') THEN
      round(p_merchant_price) + public.rendasua_commission_minor(round(p_merchant_price), p_bps)
    ELSE
      (round(p_merchant_price * 100)
        + public.rendasua_commission_minor(round(p_merchant_price * 100), p_bps)) / 100.0
  END;
$$;

CREATE OR REPLACE FUNCTION public.business_inventory_commission_bps(
  business_inventory_row public.business_inventory
)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT public.rendasua_item_commission_bps(bl.business_id)
  FROM public.business_locations bl
  WHERE bl.id = business_inventory_row.business_location_id;
$$;

CREATE OR REPLACE FUNCTION public.business_inventory_client_price(
  business_inventory_row public.business_inventory
)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT public.rendasua_client_price(
    business_inventory_row.selling_price,
    public.business_inventory_commission_bps(business_inventory_row),
    (SELECT i.currency FROM public.items i WHERE i.id = business_inventory_row.item_id)
  );
$$;

COMMENT ON FUNCTION public.business_inventory_client_price(public.business_inventory) IS
  'Hasura computed field client_price: buyer price = selling_price (merchant price) + Rendasua commission.';
