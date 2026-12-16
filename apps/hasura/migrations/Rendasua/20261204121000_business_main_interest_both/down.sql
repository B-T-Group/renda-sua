-- Postgres cannot drop an enum value in place: fold 'both' back into
-- 'sell_items' and rebuild the type without it.
UPDATE public.businesses SET main_interest = 'sell_items' WHERE main_interest = 'both';
ALTER TABLE public.businesses ALTER COLUMN main_interest DROP DEFAULT;
ALTER TYPE public.business_main_interest_enum RENAME TO business_main_interest_enum_old;
CREATE TYPE public.business_main_interest_enum AS ENUM ('sell_items', 'rent_items');
ALTER TABLE public.businesses
  ALTER COLUMN main_interest TYPE public.business_main_interest_enum
  USING main_interest::text::public.business_main_interest_enum;
ALTER TABLE public.businesses ALTER COLUMN main_interest SET DEFAULT 'sell_items';
DROP TYPE public.business_main_interest_enum_old;
