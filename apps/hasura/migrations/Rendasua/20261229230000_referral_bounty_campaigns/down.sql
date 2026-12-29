DELETE FROM public.user_messages WHERE message_type IN ('REFERRAL_BOUNTY_LAUNCHED', 'REFERRAL_BOUNTY_PAID');
DELETE FROM public.message_types WHERE id IN ('REFERRAL_BOUNTY_LAUNCHED', 'REFERRAL_BOUNTY_PAID');
DROP INDEX IF EXISTS public.idx_businesses_referred_created;
DROP TABLE IF EXISTS public.referral_bounty_notifications;
DROP TABLE IF EXISTS public.referral_bounty_reviews;
DROP TABLE IF EXISTS public.referral_bounties;
DROP TABLE IF EXISTS public.referral_bounty_campaigns;
