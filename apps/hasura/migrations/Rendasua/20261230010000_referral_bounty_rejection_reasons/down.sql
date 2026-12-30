DELETE FROM public.user_messages WHERE message_type = 'REFERRAL_BOUNTY_REJECTED';
DELETE FROM public.message_types WHERE id = 'REFERRAL_BOUNTY_REJECTED';
ALTER TABLE public.referral_bounty_reviews
  DROP CONSTRAINT IF EXISTS referral_bounty_reviews_codes,
  DROP COLUMN IF EXISTS rejection_note,
  DROP COLUMN IF EXISTS rejection_codes;
