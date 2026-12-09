-- Eat-in step 2: a location's own tables, and orders.table_id pointing at one.
-- orders.table_label stays the snapshot the customer sees (copied from the
-- table's name when it is picked), so renaming or archiving a table never
-- rewrites past orders. Writes go through the backend; Hasura gives the
-- business role read-only access.
-- Locks: ADD COLUMN (nullable, no default) with a foreign key takes a short
-- lock on orders; the new column is all NULL so the FK check is instant.
-- The orders indexes are built in 20261209160100 (its own transaction).
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.business_location_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_location_id uuid NOT NULL
    REFERENCES public.business_locations(id) ON UPDATE CASCADE ON DELETE CASCADE,
  name text NOT NULL,
  zone text NULL,
  seats smallint NULL,
  sort_order integer NOT NULL DEFAULT 0,
  archived_at timestamptz NULL,
  created_by_user_id uuid NULL
    REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_location_tables_name_length
    CHECK (char_length(name) BETWEEN 1 AND 40),
  CONSTRAINT business_location_tables_zone_length
    CHECK (zone IS NULL OR char_length(zone) BETWEEN 1 AND 30),
  CONSTRAINT business_location_tables_seats_range
    CHECK (seats IS NULL OR seats BETWEEN 1 AND 50),
  CONSTRAINT business_location_tables_sort_order_range
    CHECK (sort_order >= 0)
);

COMMENT ON TABLE public.business_location_tables IS
  'Tables a business location defines for eat-in orders. Soft-archived (archived_at), never hard-deleted by the app.';

-- One active table per name (case-insensitive) per location. Archived names can be reused.
CREATE UNIQUE INDEX IF NOT EXISTS business_location_tables_active_name_key
  ON public.business_location_tables (business_location_id, lower(name))
  WHERE archived_at IS NULL;

-- GET /business-locations/:id/tables lists active tables in sort order.
CREATE INDEX IF NOT EXISTS business_location_tables_location_sort_idx
  ON public.business_location_tables (business_location_id, sort_order)
  WHERE archived_at IS NULL;

DROP TRIGGER IF EXISTS set_public_business_location_tables_updated_at
  ON public.business_location_tables;
CREATE TRIGGER set_public_business_location_tables_updated_at
  BEFORE UPDATE ON public.business_location_tables
  FOR EACH ROW EXECUTE FUNCTION public.set_current_timestamp_updated_at();

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS table_id uuid NULL;

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_table_id_fkey;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_table_id_fkey
  FOREIGN KEY (table_id) REFERENCES public.business_location_tables(id)
  ON UPDATE CASCADE ON DELETE SET NULL;

COMMENT ON COLUMN public.orders.table_id IS
  'Location table picked for an eat-in order (null for free text or none). table_label keeps the name shown to the customer.';
