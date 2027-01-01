// Development environment configuration
const getDevelopmentEnvironment = () => {
  const hasuraUrl =
    process.env.REACT_APP_HASURA_URL ||
    'https://hasura-dev.rendasua.com/v1/graphql';
  const auth0Domain =
    process.env.REACT_APP_AUTH0_DOMAIN || 'rendasua.ca.auth0.com';
  const auth0ClientId =
    process.env.REACT_APP_AUTH0_CLIENT_ID || 'KkXPODOPy753EuBeaFttZk148wyMkvJ4';
  const auth0Audience =
    process.env.REACT_APP_AUTH0_AUDIENCE ||
    'https://rendasua.ca.auth0.com/api/v2/';

  return {
    hasuraUrl,
    auth0: {
      domain: auth0Domain,
      clientId: auth0ClientId,
      audience: auth0Audience,
    },
    isDevelopment: true,
    isProduction: false,
    isLocal: false,
    apiUrl:
      process.env.REACT_APP_API_URL || 'https://dev.api.rendasua.com/api',
    webAppOrigin: 'https://dev-app.rendasua.com',
    googleMapsBrowserApiKey:
      process.env.REACT_APP_GOOGLE_MAPS_API_KEY ||
      'AIzaSyDpI80RcSNpjLNybedvZ62QFyV4485tiyI',
    /** Cloud Map ID for advanced markers. DEMO_MAP_ID works without a styled map. */
    googleMapId: process.env.REACT_APP_GOOGLE_MAP_ID || 'DEMO_MAP_ID',
    enableDebugLogging: true,
    enableAnalytics: false,
    /** PostHog public write-only project ingest key. */
    posthogKey:
      process.env.REACT_APP_POSTHOG_KEY ??
      'phc_yNdzWqrBzEUFHSQZkYhEBaEusVgcYtnrprxvXTQLUymH',
    posthogHost:
      process.env.REACT_APP_POSTHOG_HOST || 'https://v.rendasua.com',
  };
};

export const environment = getDevelopmentEnvironment();
