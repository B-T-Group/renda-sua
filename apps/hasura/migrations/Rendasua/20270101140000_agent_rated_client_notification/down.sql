DELETE FROM public.user_messages WHERE message_type = 'AGENT_RATED_CLIENT';
DELETE FROM public.message_types WHERE id = 'AGENT_RATED_CLIENT';
