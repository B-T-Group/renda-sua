SET LOCAL lock_timeout = '5s';

ALTER TABLE public.order_tax_snapshots
  DROP COLUMN IF EXISTS pickup_switch_tax_adjustment_minor,
  DROP COLUMN IF EXISTS pickup_switch_adjustment_minor;
