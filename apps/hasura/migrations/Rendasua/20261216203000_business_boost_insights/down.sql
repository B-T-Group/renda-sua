DROP INDEX IF EXISTS public.idx_business_boosts_recently_completed;
ALTER TABLE public.business_boosts DROP COLUMN IF EXISTS meta_insights_totals;
