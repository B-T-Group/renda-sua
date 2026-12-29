DELETE FROM public.application_configurations
WHERE config_key = 'merchant_presence_delay_note_days';

DROP TABLE IF EXISTS public.merchant_presence;
DROP FUNCTION IF EXISTS public.merchant_presence_guard();
DROP FUNCTION IF EXISTS public.merchant_presence_clear_locations();
