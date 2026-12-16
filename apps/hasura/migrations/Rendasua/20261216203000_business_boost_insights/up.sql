-- Boost ads insights sync (step 5). Lifetime totals from Meta (reach is not additive across
-- days, so it can't be summed from daily snapshots) and an index for re-syncing recently
-- completed boosts during Meta's attribution / restatement window.
ALTER TABLE public.business_boosts
  ADD COLUMN meta_insights_totals jsonb NULL;

COMMENT ON COLUMN public.business_boosts.meta_insights_totals IS
  'Lifetime Meta insights for the campaign: impressions, reach, clicks, link_clicks, ctr, spend_cad, cpc_cad, synced_at.';

-- Insights cron: status = completed AND completed_at > now() - 3 days.
CREATE INDEX idx_business_boosts_recently_completed
  ON public.business_boosts (completed_at)
  WHERE status = 'completed';
