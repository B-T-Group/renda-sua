-- When phone_number changes, drop sign-in rights for the old number.
-- #1131 already cleared phone_signin_legacy. It did not clear phone_number_verified,
-- so a Hasura user-role UPDATE of phone_number left verified=true on a number the
-- user never confirmed. Login prefers verified rows, so that hijacked phone login.
--
-- If the same UPDATE also sets phone_number_verified (confirm code, admin, login
-- OTP), keep that value. Otherwise force it false.
CREATE OR REPLACE FUNCTION public.users_clear_phone_signin_legacy()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.phone_number IS DISTINCT FROM OLD.phone_number THEN
    NEW.phone_signin_legacy := false;
    IF NEW.phone_number_verified IS NOT DISTINCT FROM OLD.phone_number_verified THEN
      NEW.phone_number_verified := false;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.users_clear_phone_signin_legacy() IS
  'On phone_number change: clear phone_signin_legacy, and clear phone_number_verified unless this UPDATE also sets that flag.';
