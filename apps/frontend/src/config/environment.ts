// Environment configuration with validation
const getEnvironment = () => {
  const hasuraUrl =
    process.env.REACT_APP_HASURA_URL ||
    'https://hasura-dev.rendasua.com/v1/graphql';
  const hasuraAdminSecret =
    process.env.REACT_APP_HASURA_ADMIN_SECRET || 'myadminsecretkey';
  const auth0Domain =
    process.env.REACT_APP_AUTH0_DOMAIN || 'rendasua.ca.auth0.com';
  const auth0ClientId =
    process.env.REACT_APP_AUTH0_CLIENT_ID || 'KkXPODOPy753EuBeaFttZk148wyMkvJ4';
  const auth0Audience =
    process.env.REACT_APP_AUTH0_AUDIENCE ||
    'https://rendasua.ca.auth0.com/api/v2/';
  const isDevelopment = process.env.NODE_ENV === 'development';

  // Log environment for debugging
  console.log('Environment Configuration:', {
    hasuraUrl,
    hasuraAdminSecret: hasuraAdminSecret ? 'SET' : 'NOT SET',
    auth0Domain: auth0Domain ? 'SET' : 'NOT SET',
    auth0ClientId: auth0ClientId ? 'SET' : 'NOT SET',
    auth0Audience: auth0Audience ? 'SET' : 'NOT SET',
    isDevelopment,
    nodeEnv: process.env.NODE_ENV,
  });

  return {
    hasuraUrl,
    hasuraAdminSecret,
    auth0: {
      domain: auth0Domain,
      clientId: auth0ClientId,
      audience: auth0Audience,
    },
    isDevelopment,
    isProduction: process.env.NODE_ENV === 'production',
    isLocal:
      process.env.NODE_ENV !== 'production' &&
      process.env.NODE_ENV !== 'development',
    apiUrl: process.env.REACT_APP_API_URL || 'http://localhost:3000/api',
    /** When set (no trailing slash), share links use `/items/:id/seo` on this origin (proxy to API). */
    webAppOrigin: 'http://localhost:4200',
    /** Browser key with Places API + HTTP referrer restrictions (see Google Cloud Console). */
    googleMapsBrowserApiKey:
      process.env.REACT_APP_GOOGLE_MAPS_API_KEY ||
      'AIzaSyDpI80RcSNpjLNybedvZ62QFyV4485tiyI',
    /** Cloud Map ID for advanced markers. DEMO_MAP_ID works without a styled map. */
    googleMapId: process.env.REACT_APP_GOOGLE_MAP_ID || 'DEMO_MAP_ID',
    /** AI image cleanup (OpenAI); business + rental library endpoints */
    imageCleanupRequestTimeoutMs: 180_000,
    enableDebugLogging: isDevelopment,
    enableAnalytics: process.env.NODE_ENV === 'production',
    /** PostHog public write-only project ingest key. */
    posthogKey:
      process.env.REACT_APP_POSTHOG_KEY ??
      'phc_yNdzWqrBzEUFHSQZkYhEBaEusVgcYtnrprxvXTQLUymH',
    posthogHost:
      process.env.REACT_APP_POSTHOG_HOST || 'https://us.i.posthog.com',
  };
};

export const environment = getEnvironment();
