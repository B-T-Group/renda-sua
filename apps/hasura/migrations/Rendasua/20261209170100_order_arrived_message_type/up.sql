-- In-app notice for the business when an eat-in client taps "I'm here".
INSERT INTO public.message_types (id, comment) VALUES
  ('ORDER_CLIENT_ARRIVED', 'Eat-in order: the client has arrived at the restaurant')
ON CONFLICT (id) DO NOTHING;
