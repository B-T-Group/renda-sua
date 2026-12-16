-- Agent "Leave this store": audit who ended a dedicated assignment, and the
-- in-app + push notice type for the store owner / delegates.
-- removed_cause is nullable so legacy rows stay valid until we can infer them.

ALTER TABLE public.dedicated_agent_assignments
  ADD COLUMN IF NOT EXISTS removed_cause text;

ALTER TABLE public.dedicated_agent_assignments
  DROP CONSTRAINT IF EXISTS dedicated_agent_assignments_removed_cause_check;
ALTER TABLE public.dedicated_agent_assignments
  ADD CONSTRAINT dedicated_agent_assignments_removed_cause_check CHECK (
    removed_cause IS NULL OR removed_cause IN ('agent', 'business', 'admin')
  );

COMMENT ON COLUMN public.dedicated_agent_assignments.removed_cause IS
  'Who ended the assignment: agent (left the store), business, or admin. Null on legacy rows that cannot be inferred.';

-- Infer only where the remover is unambiguous. Agent first, then admin (platform
-- role, including superuser), then business owner or a delegate of that location.
-- A remover who is both admin and owner is tagged admin. Unclear rows stay null.

UPDATE public.dedicated_agent_assignments a
   SET removed_cause = 'agent'
  FROM public.agents ag
 WHERE a.status = 'removed'
   AND a.removed_cause IS NULL
   AND a.removed_by_user_id IS NOT NULL
   AND ag.id = a.agent_id
   AND ag.user_id = a.removed_by_user_id;

UPDATE public.dedicated_agent_assignments a
   SET removed_cause = 'admin'
 WHERE a.status = 'removed'
   AND a.removed_cause IS NULL
   AND a.removed_by_user_id IS NOT NULL
   AND EXISTS (
     SELECT 1
       FROM public.user_roles ur
      WHERE ur.user_id = a.removed_by_user_id
   );

UPDATE public.dedicated_agent_assignments a
   SET removed_cause = 'business'
  FROM public.business_locations bl
  JOIN public.businesses b ON b.id = bl.business_id
 WHERE a.status = 'removed'
   AND a.removed_cause IS NULL
   AND a.business_location_id = bl.id
   AND a.removed_by_user_id IS NOT NULL
   AND (
     b.user_id = a.removed_by_user_id
     OR EXISTS (
       SELECT 1
         FROM public.location_delegations ld
        WHERE ld.business_location_id = bl.id
          AND ld.user_id = a.removed_by_user_id
     )
   );

INSERT INTO public.message_types (id, comment) VALUES
  ('DEDICATED_AGENT_LEFT', 'A dedicated agent left a store')
ON CONFLICT (id) DO NOTHING;
