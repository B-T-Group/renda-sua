-- Backs sign-in by phone, the Auth0 Action phone lookup and the add-phone "already in use" check.
CREATE INDEX IF NOT EXISTS idx_users_phone_number ON public.users (phone_number);
