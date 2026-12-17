-- Boost ads payments (step 3, MONEY): MoMo transactions carry payment_entity = 'business_boost'
-- and entity_id = business_boosts.id (stripe_payment_transactions.payment_entity is text).
ALTER TYPE public.payment_entity_type ADD VALUE IF NOT EXISTS 'business_boost';
