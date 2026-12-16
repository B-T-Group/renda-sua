# Auth0 + Hasura: active persona in the JWT

Personas (client / agent / business) live in **Hasura**, not in Auth0 `app_metadata`. The SPA sends a **custom authorization parameter** on silent refresh so each access token’s Hasura claims match the UI’s active mode.

## First login token

The post-login Action reads `event.request.query.active_persona ?? event.request.body.active_persona`. The first token has to carry the stored persona, or a multi-persona user falls back to agent, then business, then client.

- `/authorize` (Universal Login, including the mobile AuthSession `extraParams` / `additionalParameters`) puts `active_persona` on the query.
- Password, password-realm, and passwordless OTP grants put `active_persona` on the `/oauth/token` body. Nest `POST /auth/login/verify-otp` forwards the client's `active_persona` onto that body.
- Delegation mode sends no `active_persona`. Refresh keeps the same rule. The SPA client copies `authorizationParams` at page load, and a later call that only omits the key keeps that copy. Delegation refresh sets `active_persona` to `undefined` so the merge clears it; Auth0 then drops the key from the token request.

## SPA contract

- After login or when the user switches persona, call:

  `getAccessTokenSilently({ cacheMode: 'off', authorizationParams: { active_persona: 'client' | 'agent' | 'business' } })`

- Authenticated Nest calls should send header **`X-Active-Persona`** with the same value (the app already aligns this with stored choice + JWT `x-hasura-user-id`). Nest prefers this header when the account has that profile, even if `x-hasura-allowed-roles` is stale (signup often stored only one role, and a client+agent account's default role is agent). Hasura user-scoped queries still send only a role the token allows. Client rental lists (`GET /rentals/client/bookings`, `GET /rentals/client/requests`) and booking detail therefore read through `HasuraSystemService` after Nest checks the session owner.

- **Auth0 application**: allow the custom parameter used on `/authorize` (and on the refresh path your tenant uses—confirm in Auth0 docs for your SDK version).

## Action responsibilities (Post-Login / refresh hook)

Implement in the Auth0 tenant (not in this repo):

1. Resolve the Auth0 user (`sub` / email) and query **Hasura with the admin secret** (or a dedicated secure endpoint) for that user’s rows: `users` + optional `clients`, `agents`, `businesses` by `user_id`.
2. Build **`x-hasura-allowed-roles`** from which profile rows exist (e.g. include `client`, `agent`, `business` only when the row exists). **Always include `user`** in this array (additive). Nest JWT validation and Hasura already know the `user` role; location delegates may have no persona rows.
3. Read **`active_persona`** from the authorization request (the param forwarded from `authorizationParams`). Normalize to lowercase.
4. If `active_persona` is missing and the user has **exactly one** persona, use that role as default. If **multiple** personas and param missing/invalid, choose a safe fallback (e.g. first stable order) or deny—match product rules.
5. If the user has **no persona rows** (delegate-only identity, `user_types.id = user`), set **`x-hasura-default-role = user`**. Persona users keep today’s default role (`client` / `agent` / `business`).
6. Set custom claim `https://hasura.io/jwt/claims` with:
   - `x-hasura-default-role` = validated `active_persona`, or `user` when there is no persona
   - `x-hasura-allowed-roles` = array from step 2 (always includes `user`)
   - `x-hasura-user-id` = internal user UUID (existing pattern)

## Silent refresh

If **Post-Login** does not run on refresh, add the hook Auth0 documents for your flow (e.g. **Credentials Exchange** or the current equivalent) so `active_persona` still reaches claim customization.

When the UI is in **delegation mode**, silent refresh should pass **no `active_persona`**. The Action must then set **`x-hasura-default-role = user`** (do not invent a fourth persona). Nest still identifies the user via `x-hasura-user-id`; `/api/delegate/*` uses **`X-Active-Delegation`**, not a Hasura `business` role.

The `location_delegations` feature flag is on in production. The Auth0 Action must include `user` in `x-hasura-allowed-roles` (and use `user` as default when there is no persona) so location delegates can authenticate.

## No `app_metadata` for personas

Do not store persona list or active persona in Auth0 `app_metadata` for this design; Hasura remains the source of truth.

## Allowed roles stay in step with profiles (mid-session persona added)

The Credentials Exchange (token refresh) path reads `app_metadata.rendasua_allowed_roles`, which signup writes once. An interactive login recomputes it from the profile rows, but a refresh does not, so an account that adds a persona later keeps a token whose `x-hasura-allowed-roles` lacks it (the Hasura role then falls back to the old default, and business-only columns error out).

The backend now closes that gap: `POST /users/me/personas/:persona` and (throttled to once per 10 minutes per account) `GET /users/me` call `Auth0Service.ensureAllowedRolesForPersonas`. It reads the user's own persona rows from the database and **adds** any missing `client` / `agent` / `business` role (plus `user`) to `rendasua_allowed_roles`. It never removes a role, never writes the user id or default role, and ignores any name outside those four. The next refresh picks the roles up. Item lists for the business do not wait for that: they are read with admin rights after the business is resolved from the caller's own profile.
