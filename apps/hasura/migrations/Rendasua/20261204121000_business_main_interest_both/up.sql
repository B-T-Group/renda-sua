-- Businesses can focus on selling, renting, or both. The value must be
-- committed before it is used, so it lives in its own migration.
ALTER TYPE public.business_main_interest_enum ADD VALUE IF NOT EXISTS 'both';
