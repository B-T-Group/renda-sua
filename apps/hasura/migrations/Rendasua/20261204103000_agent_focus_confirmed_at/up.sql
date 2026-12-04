-- When the agent last picked a focus themselves (signup, enroll, profile, or
-- the Home choice screen). NULL means the focus is the column default and the
-- app should ask "How do you want to earn?" once.
ALTER TABLE public.agents
  ADD COLUMN focus_confirmed_at timestamptz NULL;

COMMENT ON COLUMN public.agents.focus_confirmed_at IS
  'Set when the agent explicitly chooses a focus. NULL = never asked; the app shows the earn-choice screen once.';
