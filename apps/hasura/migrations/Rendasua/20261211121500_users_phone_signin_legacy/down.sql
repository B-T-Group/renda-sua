DROP TRIGGER IF EXISTS trg_users_clear_phone_signin_legacy ON public.users;
DROP FUNCTION IF EXISTS public.users_clear_phone_signin_legacy();
ALTER TABLE public.users DROP COLUMN IF EXISTS phone_signin_legacy;
