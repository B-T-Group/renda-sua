ALTER TABLE public.businesses
  DROP CONSTRAINT IF EXISTS businesses_signup_activities_chk;
ALTER TABLE public.businesses
  DROP COLUMN IF EXISTS signup_activities;
