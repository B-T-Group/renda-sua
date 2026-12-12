-- Restore the #1131 trigger body (legacy marker only).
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

COMMENT ON FUNCTION public.users_clear_phone_signin_legacy() IS
  'True when the current phone_number was on the account before add-phone verification shipped. Such a phone can sign in even if phone_number_verified is false. Cleared by trigger whenever phone_number changes.';
