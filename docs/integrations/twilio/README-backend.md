# Twilio (Backend)

## What Twilio is

Twilio is commonly used to send SMS and make phone calls.

## How it’s used in this repo (current state)

- The backend configuration includes Twilio environment variables and the dependency exists in `package.json`.
- **However, the current SMS sending path uses Orange SMS** (see `docs/integrations/sms/README-backend.md`).
- Treat Twilio as **available/optional** rather than active today.

## Configuration keys present (Backend)

If Twilio is enabled in the future, these are the keys already modeled in backend config:

- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_PHONE_NUMBER`

And the global SMS toggle:

- `SMS_ENABLED=true`

## What can break

Nothing today, since Twilio is not actively used by the runtime SMS service.


## Twilio Verify (phone verification, `POST /twilio-verify/start` and `/verify`)

Separate from the SMS service above. Used by the profile / mobile-money phone verification dialogs.

- Env: `TWILIO_ACCOUNT_SID`, `TWILIO_ACCOUNT_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`.
- `start` accepts `channel`: `whatsapp` (default), `sms`, `call`. A `whatsapp` request that Twilio rejects (WhatsApp not configured on the Verify service, number not on WhatsApp, delivery blocked, or a 5xx) is retried **once** over SMS. The response `data.channel` is the channel actually used; `data.fallback_used` / `data.fallback_reason` describe a fallback. Concurrent starts for the same number+channel share one Twilio request.
- Errors are `{ success: false, error, code, retry_after_seconds? }` with stable codes: `PHONE_VERIFY_MAX_ATTEMPTS` (60203), `PHONE_VERIFY_RATE_LIMITED` (60212, 20429, 429), `PHONE_VERIFY_INVALID_NUMBER` (60200, 21211), `PHONE_VERIFY_NOT_MOBILE` (60205), `PHONE_VERIFY_BLOCKED` (60410, 60238), `PHONE_VERIFY_INVALID_CHANNEL`, `PHONE_VERIFY_MAX_CHECKS` (60202), `PHONE_VERIFY_CODE_EXPIRED` (20404), `PHONE_VERIFY_SEND_FAILED`.
- WhatsApp needs a WhatsApp sender attached to the Verify service in the Twilio console (see Twilio "Verify WhatsApp: bring your own sender"). Until then every code goes out by SMS via the fallback.
- Login/signup OTPs do **not** use this service (they use Auth0 passwordless).
