ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_table_label_length;
ALTER TABLE public.orders
  DROP COLUMN IF EXISTS table_label;
