// Initialize before the app and router evaluate, including on short-link visits.
import './utils/heycatch';
import { Auth0Provider } from '@auth0/auth0-react';
import { SnackbarProvider } from 'notistack';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import '@fontsource-variable/inter';
import '@fontsource-variable/sora';
import './styles/apple-fonts.css';

import App from './app/app';
import {
  postLoginDestination,
  withInstalledAppEntry,
} from './utils/marketingRoutes';
import { applyCrossHostRedirect } from './utils/siteHosts';
import { AnalyticsInit } from './components/analytics/AnalyticsInit';
import AuthSessionObservedTracker from './components/analytics/AuthSessionObservedTracker';
import PostHogIdentityTracker from './components/analytics/PostHogIdentityTracker';
import HeyCatchIdentityTracker from './components/analytics/HeyCatchIdentityTracker';
import { completeAuthIntentFromPendingStorage } from './utils/authFunnelTracking';
import { environment } from './config/environment';
import { authorizationParamsWithActivePersona } from './utils/activePersonaStorage';
import { CartProvider } from './contexts/CartContext';
import { LoadingProvider } from './contexts/LoadingContext';
import { MarketProvider } from './contexts/MarketContext';
import { expectCountryDetection } from './utils/countryDetectionReady';
import { readBootstrapCountryCode } from './utils/marketStorage';
import { AuthGateProvider } from './contexts/AuthGateContext';
import { restoreSwitchAccountRoute } from './utils/logoutNavigation';
import { SessionAuthProvider } from './contexts/SessionAuthContext';
import { UserProfileProvider } from './contexts/UserProfileContext';
import { ImageEnhancementsProvider } from './hooks/useImageEnhancements';
import { i18nInitPromise } from './i18n';
import ApolloProvider from './providers/ApolloProvider';
import WebSocialSignInOverlay from './components/auth/WebSocialSignInOverlay';
import { theme } from './theme/theme';
import {
  registerServiceWorker,
  skipWaitingAndReload,
} from './pwa/registerServiceWorker';

registerServiceWorker({
  onUpdateReady: () => {
    const shouldReload = window.confirm(
      'A new version of Rendasua is available. Reload to update now?'
    );
    if (shouldReload) {
      void skipWaitingAndReload();
    }
  },
});

// Create auth0 config from environment
const auth0Config = {
  domain: environment.auth0.domain,
  clientId: environment.auth0.clientId,
  authorizationParams: authorizationParamsWithActivePersona({
    redirect_uri: `${window.location.origin}/app`,
    audience: environment.auth0.audience,
    scope: 'openid profile email',
  }),
  cacheLocation: 'localstorage' as const,
  useRefreshTokens: true,
  skipRedirectCallback: window.location.pathname === '/loading-demo',
  // Performance optimizations
  advancedOptions: {
    defaultScope: 'openid profile email',
  },
};

const Auth0ProviderWithNavigate: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const navigate = useNavigate();
  return (
    <Auth0Provider
      {...auth0Config}
      onRedirectCallback={(appState) => {
        void completeAuthIntentFromPendingStorage();
        const target = postLoginDestination((appState as any)?.returnTo);
        navigate(target, { replace: true });
      }}
    >
      {children}
    </Auth0Provider>
  );
};

async function bootstrap() {
  restoreSwitchAccountRoute();
  // Host split: send app routes on the marketing host (and marketing
  // pages on the app host) to the right host before anything renders.
  if (applyCrossHostRedirect()) return;
  withInstalledAppEntry();
  await i18nInitPromise;
  // The root index.html is also served for other routes through a hosting fallback.
  // Drop its snapshot markup there; SEOHead removes any remaining snapshot markup.
  document
    .querySelectorAll('script[data-seo-snapshot="true"]')
    .forEach((el) => {
      if (document.documentElement.hasAttribute('data-seo-other-page')) {
        el.remove();
      }
    });
  const root = ReactDOM.createRoot(
    document.getElementById('root') as HTMLElement
  );
  // Capture first visits before MarketProvider stores its default market.
  // Providers outside <App /> also load client flags.
  try {
    if (!readBootstrapCountryCode()) expectCountryDetection();
  } catch {
    // Storage can be unavailable; client flags then use the default market.
  }
  root.render(
    <StrictMode>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <BrowserRouter
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          <Auth0ProviderWithNavigate>
            <AnalyticsInit />
            <LoadingProvider>
              <SessionAuthProvider>
                <AuthGateProvider>
                <AuthSessionObservedTracker />
                <UserProfileProvider>
                  <WebSocialSignInOverlay />
                  <PostHogIdentityTracker />
                  <HeyCatchIdentityTracker />
                  <MarketProvider>
                    <CartProvider>
                      <SnackbarProvider maxSnack={3} autoHideDuration={4000}>
                        <ImageEnhancementsProvider>
                          <ApolloProvider>
                            <App />
                          </ApolloProvider>
                        </ImageEnhancementsProvider>
                      </SnackbarProvider>
                    </CartProvider>
                  </MarketProvider>
                </UserProfileProvider>
                </AuthGateProvider>
              </SessionAuthProvider>
            </LoadingProvider>
          </Auth0ProviderWithNavigate>
        </BrowserRouter>
      </ThemeProvider>
    </StrictMode>
  );
}

void bootstrap();
