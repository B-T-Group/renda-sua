-- Quick rejection reasons for referral bonus reviews.
-- rejection_reason keeps a readable summary in the referrer's language, so the
-- existing CHECK and older app versions keep working.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.referral_bounty_reviews
  ADD COLUMN IF NOT EXISTS rejection_codes TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS rejection_note TEXT;

ALTER TABLE public.referral_bounty_reviews
  ADD CONSTRAINT referral_bounty_reviews_codes CHECK (rejection_codes <@ ARRAY['images_blurry', 'images_unclear', 'prices_off', 'duplicate_or_fake', 'self_referral', 'listing_rules']::text[]);

COMMENT ON COLUMN public.referral_bounty_reviews.rejection_codes IS
  'Quick rejection reasons picked by the reviewer. Clients translate these codes.';
COMMENT ON COLUMN public.referral_bounty_reviews.rejection_note IS
  'Optional free-text rejection note, shown to the referrer. Required when no code is picked.';

INSERT INTO public.message_types (id, comment) VALUES
  ('REFERRAL_BOUNTY_REJECTED', 'Referral bonus rejected by an admin')
ON CONFLICT (id) DO NOTHING;
