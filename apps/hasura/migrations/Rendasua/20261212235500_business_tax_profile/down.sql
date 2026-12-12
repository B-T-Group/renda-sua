ALTER TABLE public.orders DROP COLUMN IF EXISTS items_tax_exempt, DROP COLUMN IF EXISTS stripe_receipt_url;
ALTER TABLE public.businesses
  DROP COLUMN IF EXISTS is_tax_exempt,
  DROP COLUMN IF EXISTS gst_number,
  DROP COLUMN IF EXISTS qst_number;
