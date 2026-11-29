-- Dedicated agents get the offer first. An agent can opt in to being assigned directly
-- (instead of offered) when they are the only eligible dedicated agent for a slot. Default off.
ALTER TABLE public.agents
  ADD COLUMN IF NOT EXISTS dedicated_auto_assign boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.agents.dedicated_auto_assign IS
  'Agent setting: auto-assign scheduled orders on my dedicated slots when I am the only eligible dedicated agent (otherwise I get an offer).';
