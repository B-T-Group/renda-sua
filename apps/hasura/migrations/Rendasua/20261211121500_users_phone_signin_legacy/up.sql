-- Grandfather phones that existed before add-phone verification (Samuel, 2026-12-11):
-- existing phones, confirmed or not, keep working for SMS / phone sign-in.
-- Only a phone added or changed after this migration must be confirmed by code.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS phone_signin_legacy BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.users.phone_signin_legacy IS
  'True when the current phone_number was on the account before add-phone verification shipped. Such a phone can sign in even if phone_number_verified is false. Cleared by trigger whenever phone_number changes.';

UPDATE public.users
SET phone_signin_legacy = true
WHERE phone_number IS NOT NULL
  AND btrim(phone_number) <> ''
  AND phone_signin_legacy = false;

-- Any change of phone_number (profile, payment phone, direct GraphQL, admin) drops the
-- legacy marker, so the new number must be confirmed (phone_number_verified = true).
CREATE OR REPLACE FUNCTION public.users_clear_phone_signin_legacy()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.phone_number IS DISTINCT FROM OLD.phone_number THEN
    NEW.phone_signin_legacy := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_clear_phone_signin_legacy ON public.users;
CREATE TRIGGER trg_users_clear_phone_signin_legacy
  BEFORE UPDATE OF phone_number ON public.users
  FOR EACH ROW
  EXECUTE PROCEDURE public.users_clear_phone_signin_legacy();
