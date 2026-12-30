-- Social sign-in (Google & Apple) identity mapping (issue #507).
-- Maps external provider subjects to Rendasua users so returning users
-- (including Apple Private Email Relay accounts) always resolve by (provider, provider_sub).

CREATE TABLE IF NOT EXISTS public.user_auth_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google', 'apple')),
  provider_sub text NOT NULL,
  auth0_user_id text,
  email text,
  is_private_relay boolean NOT NULL DEFAULT false,
  apple_refresh_token_encrypted text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_auth_identities_provider_sub_uidx
  ON public.user_auth_identities (provider, provider_sub);

CREATE INDEX IF NOT EXISTS user_auth_identities_user_id_idx
  ON public.user_auth_identities (user_id);

CREATE INDEX IF NOT EXISTS user_auth_identities_auth0_user_id_idx
  ON public.user_auth_identities (auth0_user_id)
  WHERE auth0_user_id IS NOT NULL;
