-- Eat-in step 2 (own transaction, after 20261209160000).
-- Busy marks: open eat-in orders per table at one location
-- (GET /business-locations/:id/tables filters location + table_id not null +
-- current_status in confirmed/preparing/ready_for_pickup). Partial on
-- table_id IS NOT NULL only, so the planner can always prove it from the
-- query (a status list sent as a prepared parameter could not match a
-- status-partial index under a generic plan); current_status is a key column
-- instead. Holds only orders with a picked table; it starts empty.
-- Plain CREATE INDEX (not CONCURRENTLY): hasura migrate apply runs each
-- migration in a transaction, where CONCURRENTLY is not allowed.
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS idx_orders_location_table_active
  ON public.orders (business_location_id, current_status)
  WHERE table_id IS NOT NULL;

-- ON DELETE SET NULL from business_location_tables (a location deleted with
-- its tables) looks orders up by table_id.
CREATE INDEX IF NOT EXISTS idx_orders_table_id
  ON public.orders (table_id)
  WHERE table_id IS NOT NULL;
