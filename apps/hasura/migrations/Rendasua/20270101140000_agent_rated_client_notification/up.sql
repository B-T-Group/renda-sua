-- In-app message type for a delivery agent rating the client.
INSERT INTO public.message_types (id, comment)
VALUES
  ('AGENT_RATED_CLIENT', 'Delivery agent rated the client after a completed order')
ON CONFLICT (id) DO NOTHING;
