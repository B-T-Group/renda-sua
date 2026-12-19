CREATE INDEX IF NOT EXISTS idx_orders_business_paid_created_at
  ON public.orders (business_id, created_at ASC)
  WHERE payment_status = 'paid';
