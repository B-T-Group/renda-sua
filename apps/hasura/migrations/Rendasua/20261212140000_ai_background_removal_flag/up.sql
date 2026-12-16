-- Background removal ("Remove background") for item and rental photos.
-- The flag inserts false and stays off in every environment until someone turns it on by hand.
-- Do not enable this from a workflow. Past background-removed photos and results keep working.

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, boolean_value,
  country_code, status, version, tags
)
SELECT
  'ai_background_removal_enabled',
  'Photo background removal',
  'Shows the Remove background option on photos and lets the server queue new background-removal jobs. When false, new requests are refused and the option is hidden; existing results still show and can be reviewed. Global row, default false.',
  'boolean', false, NULL, 'active', 1,
  ARRAY['ai', 'images', 'feature-flag']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'ai_background_removal_enabled' AND country_code IS NULL
);
