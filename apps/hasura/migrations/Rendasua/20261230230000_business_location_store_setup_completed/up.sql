-- Track whether a newly signed-up business location has completed the in-app
-- "Finish your store" checklist (restaurant type for mixed activities,
-- commission pricing, and working hours). Existing locations default to true
-- so no existing merchant is blocked; new identity-last business signups set
-- this to false and must complete the checklist before publishing the first item.
ALTER TABLE public.business_locations
  ADD COLUMN IF NOT EXISTS store_setup_completed boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.business_locations.store_setup_completed IS
  'True once the Finish your store checklist (restaurant type if mixed, commission pricing, working hours) is completed. Required before first item publish.';
