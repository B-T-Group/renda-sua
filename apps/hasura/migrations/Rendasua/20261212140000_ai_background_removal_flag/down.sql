DELETE FROM public.application_configurations
WHERE config_key = 'ai_background_removal_enabled' AND country_code IS NULL;
