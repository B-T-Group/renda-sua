-- Business tax profile (Samuel 2026-12-12). Profile settings, not feature flags.
--   is_tax_exempt: item lines are charged no tax for this business (Stripe Tax markets);
--     tax on Rendasua's commission and service fee is still charged. Frozen on each order
--     at checkout as orders.items_tax_exempt (like the commission rate).
--   gst_number / qst_number: the business's own registration numbers, printed on the buyer
--     receipt under the item-tax group; omitted when empty.
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS is_tax_exempt boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS gst_number text,
  ADD COLUMN IF NOT EXISTS qst_number text;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS items_tax_exempt boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stripe_receipt_url text;
COMMENT ON COLUMN public.orders.stripe_receipt_url IS 'Stripe hosted receipt (charge.succeeded). Card orders only.';

COMMENT ON COLUMN public.businesses.is_tax_exempt IS 'Business selected Tax exempt: no tax on its item lines. Commission and service fee tax still apply.';
COMMENT ON COLUMN public.orders.items_tax_exempt IS 'businesses.is_tax_exempt frozen at checkout.';
