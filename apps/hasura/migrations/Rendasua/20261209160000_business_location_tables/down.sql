ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_table_id_fkey;
ALTER TABLE public.orders DROP COLUMN IF EXISTS table_id;
DROP TABLE IF EXISTS public.business_location_tables;
