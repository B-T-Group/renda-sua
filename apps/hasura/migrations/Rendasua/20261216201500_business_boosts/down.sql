DROP TABLE IF EXISTS public.business_boost_stats_snapshots;
DROP TABLE IF EXISTS public.business_boost_creatives;
DROP TABLE IF EXISTS public.business_boosts;
DELETE FROM public.application_configurations
  WHERE config_key = 'business_boost_fee_percent' AND country_code IS NULL;
DROP TABLE IF EXISTS public.business_boost_packages;
