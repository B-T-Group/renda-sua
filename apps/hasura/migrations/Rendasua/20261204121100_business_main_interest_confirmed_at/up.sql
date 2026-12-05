-- When the business last picked its focus itself (signup, enrolment, or the
-- Home choice / switch sheet). NULL means the focus is the column default and
-- the app should ask "What does your business do?" once.
ALTER TABLE public.businesses
  ADD COLUMN main_interest_confirmed_at timestamptz NULL;

COMMENT ON COLUMN public.businesses.main_interest_confirmed_at IS
  'Set when the business explicitly chooses a focus. NULL = never asked; the app shows the focus-choice screen once.';
