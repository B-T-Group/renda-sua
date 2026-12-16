-- In-app notices for the table an eat-in order gets (confirm, assign, change).
INSERT INTO public.message_types (id, comment) VALUES
  ('ORDER_TABLE_ASSIGNED', 'Eat-in order: the restaurant reserved a table for the client'),
  ('ORDER_TABLE_CHANGED', 'Eat-in order: the restaurant moved the client to another table')
ON CONFLICT (id) DO NOTHING;
