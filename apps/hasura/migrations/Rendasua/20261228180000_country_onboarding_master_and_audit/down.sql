DROP TABLE IF EXISTS public.country_onboarding_runs;

DROP INDEX IF EXISTS idx_country_onboarding_configs_payment_rail;
DROP INDEX IF EXISTS idx_country_onboarding_configs_launch_status;

ALTER TABLE public.country_onboarding_configs
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_tax_mode_check,
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_launch_status_check,
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_otp_channel_check,
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_payment_rail_check,
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_region_check,
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_language_check;

ALTER TABLE public.country_onboarding_configs
  DROP COLUMN IF EXISTS max_cash_order_amount,
  DROP COLUMN IF EXISTS cash_at_pickup_enabled,
  DROP COLUMN IF EXISTS diaspora_payer_enabled,
  DROP COLUMN IF EXISTS tax_rate_percent,
  DROP COLUMN IF EXISTS tax_mode,
  DROP COLUMN IF EXISTS boost_enabled,
  DROP COLUMN IF EXISTS launch_status,
  DROP COLUMN IF EXISTS signup_otp_channel,
  DROP COLUMN IF EXISTS payment_rail,
  DROP COLUMN IF EXISTS market_region,
  DROP COLUMN IF EXISTS currency_decimals,
  DROP COLUMN IF EXISTS timezone,
  DROP COLUMN IF EXISTS default_language,
  DROP COLUMN IF EXISTS dial_code,
  DROP COLUMN IF EXISTS country_aliases,
  DROP COLUMN IF EXISTS country_name;
