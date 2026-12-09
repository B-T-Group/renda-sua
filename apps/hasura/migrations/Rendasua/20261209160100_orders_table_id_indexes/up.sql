-- Eat-in step 2 (own transaction, after 20261209160000).
-- Busy marks: active eat-in orders per table at one location
-- (GET /business-locations/:id/tables). Partial, so it holds only orders
-- with a table that are still open; it starts empty.
-- Plain CREATE INDEX (not CONCURRENTLY): hasura migrate apply runs each
-- migration in a transaction, where CONCURRENTLY is not allowed.
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS idx_orders_location_table_active
  ON public.orders (business_location_id, table_id)
  WHERE table_id IS NOT NULL
    AND current_status IN ('confirmed', 'preparing', 'ready_for_pickup');

-- ON DELETE SET NULL from business_location_tables (a location deleted with
-- its tables) looks orders up by table_id.
CREATE INDEX IF NOT EXISTS idx_orders_table_id
  ON public.orders (table_id)
  WHERE table_id IS NOT NULL;
