-- A phone change must drop both sign-in proofs (Samuel, 2026-12-12).
-- 20261211121500 cleared phone_signin_legacy only. phone_number_verified was left
-- as it was, so a verified account that changed phone_number (profile, direct
-- GraphQL, admin) kept SMS / phone sign-in on the new number with no code.
-- The user role also cannot write phone_number_verified, so that flag has to
-- be cleared here, inside the update, not by the GraphQL mutation.
CREATE OR REPLACE FUNCTION public.users_clear_phone_signin_legacy()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.phone_number IS DISTINCT FROM OLD.phone_number THEN
    NEW.phone_signin_legacy := false;
    NEW.phone_number_verified := false;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.users_clear_phone_signin_legacy() IS
  'When phone_number changes, clears phone_signin_legacy and phone_number_verified so the new number cannot sign in until it is confirmed by a later update that does not change the phone.';
