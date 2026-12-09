-- Eat-in "I'm here": when the client told the restaurant they have arrived.
-- NULL = not arrived (or undone). Written only by the backend
-- (POST/DELETE /orders/:id/arrived); clients and the business read it.
-- Locks: nullable ADD COLUMN with no default is metadata-only (no rewrite),
-- so the lock on orders is momentary. No index: it is only read with the
-- order row (by primary key) and never filtered on.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS client_arrived_at timestamptz;

COMMENT ON COLUMN public.orders.client_arrived_at IS
  'Eat-in orders: when the client tapped "I''m here". NULL when not arrived or undone. A signal only; payment is unchanged.';
