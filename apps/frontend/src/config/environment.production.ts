// Production environment configuration
const getProductionEnvironment = () => {
  const hasuraUrl =
    process.env.REACT_APP_HASURA_URL ||
    process.env.HASURA_GRAPHQL_ENDPOINT ||
    'https://hasura.rendasua.com/v1/graphql';
  const auth0Domain =
    process.env.REACT_APP_AUTH0_DOMAIN || 'rendasua-prod.ca.auth0.com';
  const auth0ClientId =
    process.env.REACT_APP_AUTH0_CLIENT_ID || 'aIAEhMVPX6ENAdVU2gzZguYJYhlp2xCM';
  const auth0Audience =
    process.env.REACT_APP_AUTH0_AUDIENCE ||
    'https://rendasua-prod.ca.auth0.com/api/v2/';

  return {
    hasuraUrl,
    auth0: {
      domain: auth0Domain,
      clientId: auth0ClientId,
      audience: auth0Audience,
    },
    isDevelopment: false,
    isProduction: true,
    isLocal: false,
    apiUrl: 'https://prod.api.rendasua.com/api',
    webAppOrigin: 'https://app.rendasua.com',
    googleMapsBrowserApiKey:
      process.env.REACT_APP_GOOGLE_MAPS_API_KEY ||
      'AIzaSyDpI80RcSNpjLNybedvZ62QFyV4485tiyI',
    /** Cloud Map ID for advanced markers. DEMO_MAP_ID works without a styled map. */
    googleMapId: process.env.REACT_APP_GOOGLE_MAP_ID || 'DEMO_MAP_ID',
    enableDebugLogging: false,
    enableAnalytics: true,
    /** PostHog public write-only project ingest key. */
    posthogKey:
      process.env.REACT_APP_POSTHOG_KEY ??
      'phc_yNdzWqrBzEUFHSQZkYhEBaEusVgcYtnrprxvXTQLUymH',
    posthogHost:
      process.env.REACT_APP_POSTHOG_HOST || 'https://v.rendasua.com',
  };
};

export const environment = getProductionEnvironment();
