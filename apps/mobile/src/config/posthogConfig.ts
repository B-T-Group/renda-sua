/** Public write-only PostHog project ingest key. */
export const POSTHOG_KEY =
  process.env.EXPO_PUBLIC_POSTHOG_KEY ??
  'phc_yNdzWqrBzEUFHSQZkYhEBaEusVgcYtnrprxvXTQLUymH';

export const POSTHOG_HOST =
  process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com';
