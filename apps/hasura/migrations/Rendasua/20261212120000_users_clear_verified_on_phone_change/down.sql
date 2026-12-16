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
  'Clears phone_signin_legacy when phone_number changes.';
