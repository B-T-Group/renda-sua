-- Free-text table the kitchen gives an eat-in cooked-food order.
-- Written only by the backend (confirm or assign-table endpoints).

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS table_label text NULL;

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_table_label_length;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_table_label_length
  CHECK (table_label IS NULL OR char_length(table_label) BETWEEN 1 AND 40);

COMMENT ON COLUMN public.orders.table_label IS
  'Table the business assigned to an eat-in cooked-food order (free text, max 40 chars). Null when none.';
