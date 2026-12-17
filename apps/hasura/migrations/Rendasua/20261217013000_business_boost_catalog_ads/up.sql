-- Boost ads become catalog ads (Samuel, 2026-12-16): each boost runs on a Meta product set of
-- the business's catalog products and one catalog creative. Ids are saved as soon as they exist so
-- a retried approval resumes instead of duplicating Meta objects. Not exposed to the business role.
ALTER TABLE public.business_boosts
  ADD COLUMN IF NOT EXISTS meta_product_set_id text NULL,
  ADD COLUMN IF NOT EXISTS meta_creative_id text NULL;

COMMENT ON COLUMN public.business_boosts.meta_product_set_id IS 'Meta product set (catalog filter custom_label_0 = business id, alcohol excluded) the boost ad runs on';
COMMENT ON COLUMN public.business_boosts.meta_creative_id IS 'Meta catalog (carousel) creative of the boost ad';
