DELETE FROM public.message_types m
WHERE m.id = 'DEDICATED_AGENT_LEFT'
  AND NOT EXISTS (SELECT 1 FROM public.user_messages u WHERE u.message_type = m.id);

ALTER TABLE public.dedicated_agent_assignments
  DROP CONSTRAINT IF EXISTS dedicated_agent_assignments_removed_cause_check;
ALTER TABLE public.dedicated_agent_assignments
  DROP COLUMN IF EXISTS removed_cause;
