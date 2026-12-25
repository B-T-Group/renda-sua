-- Cash at Pickup: zero-fee store pickup & eat-in across all markets,
-- per-location opt-out & optional cash ceiling, and 90-day buyer no-show strikes.

-- 1. Allow 'cash' in payment_source_enum for Cash at Pickup orders.
ALTER TYPE public.payment_source_enum ADD VALUE IF NOT EXISTS 'cash';

-- 2. Per-location Cash at Pickup settings.
ALTER TABLE public.business_locations
  ADD COLUMN IF NOT EXISTS allow_cash_at_pickup BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS max_cash_order_amount NUMERIC(12, 2) NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'business_locations_max_cash_order_amount_positive'
  ) THEN
    ALTER TABLE public.business_locations
      ADD CONSTRAINT business_locations_max_cash_order_amount_positive
      CHECK (max_cash_order_amount IS NULL OR max_cash_order_amount > 0);
  END IF;
END $$;

COMMENT ON COLUMN public.business_locations.allow_cash_at_pickup IS
  'Whether Cash at Pickup is accepted at this location in online-ready markets. Always treated as enabled in cash-only markets.';
COMMENT ON COLUMN public.business_locations.max_cash_order_amount IS
  'Optional maximum Cash at Pickup order total in the location currency (NULL = no cap).';

-- 3. Cash collection audit columns on orders.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS cash_collected_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS cash_collected_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.orders.cash_collected_at IS
  'Timestamp when the merchant or authorized delegate confirmed receiving cash at pickup/eat-in.';
COMMENT ON COLUMN public.orders.cash_collected_by_user_id IS
  'User ID of the business owner or delegate who confirmed cash receipt.';

-- 4. Partial indexes on orders for fast open-cash-order cap & buyer reliability counts.
CREATE INDEX IF NOT EXISTS idx_orders_client_cash_open
  ON public.orders (client_id, created_at DESC)
  WHERE payment_method = 'cash_at_pickup'
    AND current_status NOT IN ('complete', 'cancelled', 'failed', 'refunded');

CREATE INDEX IF NOT EXISTS idx_orders_client_cash_completed
  ON public.orders (client_id, completed_at DESC)
  WHERE payment_method = 'cash_at_pickup'
    AND current_status = 'complete';

CREATE INDEX IF NOT EXISTS idx_orders_cash_ready_stale
  ON public.orders (updated_at ASC)
  WHERE payment_method = 'cash_at_pickup'
    AND current_status = 'ready_for_pickup';

-- 5. Buyer Cash at Pickup no-show strikes (rolling 90-day ladder).
CREATE TABLE IF NOT EXISTS public.client_cash_pickup_strikes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  business_location_id UUID NOT NULL REFERENCES public.business_locations(id) ON DELETE CASCADE,
  recorded_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  reason TEXT NOT NULL DEFAULT 'client_no_show',
  notes TEXT NULL,
  cleared_at TIMESTAMPTZ NULL,
  cleared_reason TEXT NULL,
  disputed_at TIMESTAMPTZ NULL,
  dispute_notes TEXT NULL,
  dispute_status TEXT NULL CHECK (
    dispute_status IS NULL OR dispute_status IN ('pending', 'upheld', 'rejected')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.client_cash_pickup_strikes IS
  'Verified Cash at Pickup buyer no-show strikes used for the rolling 90-day 3-strike ladder and 5-completed-order forgiveness.';

CREATE INDEX IF NOT EXISTS idx_client_cash_pickup_strikes_user_active
  ON public.client_cash_pickup_strikes (user_id, created_at DESC)
  WHERE cleared_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_client_cash_pickup_strikes_client_active
  ON public.client_cash_pickup_strikes (client_id, created_at DESC)
  WHERE cleared_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_client_cash_pickup_strikes_business
  ON public.client_cash_pickup_strikes (business_id, created_at DESC);

-- 6. Configurable grace windows & auto-expiry for Cash at Pickup.
INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'cash_pickup_noshow_grace_minutes_food',
  'Cash at Pickup no-show grace (food/restaurants)',
  'Minutes after ready_for_pickup before a restaurant or cooked-food merchant can mark a Cash at Pickup order as no-show.',
  'number', 45, 15, 480, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_pickup', 'noshow']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'cash_pickup_noshow_grace_minutes_food' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'cash_pickup_noshow_grace_minutes_retail',
  'Cash at Pickup no-show grace (retail)',
  'Minutes after ready_for_pickup before a retail merchant can mark a Cash at Pickup order as no-show.',
  'number', 120, 30, 1440, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_pickup', 'noshow']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'cash_pickup_noshow_grace_minutes_retail' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'cash_pickup_stale_expire_hours',
  'Cash at Pickup stale auto-expire hours',
  'Hours after ready_for_pickup before an uncollected Cash at Pickup order is auto-expired by the cleanup job.',
  'number', 24, 2, 168, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_pickup', 'cleanup']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'cash_pickup_stale_expire_hours' AND country_code IS NULL
);
