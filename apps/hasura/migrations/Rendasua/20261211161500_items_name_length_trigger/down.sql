DROP TRIGGER IF EXISTS trg_items_name_length_update ON public.items;
DROP TRIGGER IF EXISTS trg_items_name_length_insert ON public.items;
DROP FUNCTION IF EXISTS public.items_assert_name_length();
