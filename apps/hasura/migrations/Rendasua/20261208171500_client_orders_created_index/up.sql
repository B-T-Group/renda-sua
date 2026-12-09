-- Client: GET /orders for the buyer (client_id, newest first, optional limit),
-- the Home active-orders strip and the "is this my first order" probe.
-- The single-column idx_orders_client_id and idx_orders_created_at stay in
-- place; this one lets Postgres read the newest N rows of one client in order
-- instead of sorting every order the client ever placed.
--
-- Plain CREATE INDEX (not CONCURRENTLY): hasura migrate apply runs each
-- migration in a transaction, where CONCURRENTLY is not allowed.
CREATE INDEX IF NOT EXISTS idx_orders_client_created
  ON public.orders (client_id, created_at DESC);
