-- Slot capacity: both GET /delivery-windows/slots (one day) and
-- GET /delivery-windows/slots/range (up to 31 days) count live windows with
-- slot_id IN (...) AND preferred_date = / BETWEEN. The single-column
-- idx_delivery_time_windows_slot_id and _date indexes stay in place; this one
-- answers the whole predicate from one index.
--
-- Plain CREATE INDEX (not CONCURRENTLY): hasura migrate apply runs each
-- migration in a transaction, where CONCURRENTLY is not allowed.
CREATE INDEX IF NOT EXISTS idx_delivery_time_windows_slot_date
  ON public.delivery_time_windows (slot_id, preferred_date);
