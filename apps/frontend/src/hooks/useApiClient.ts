import { applyBuyerPrices } from '../utils/buyerPrices';
import { dispatchPhoneNumberRequired } from '../utils/phoneNumberRequiredEvents';
import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import { useCallback, useMemo } from 'react';
import { environment } from '../config/environment';
import {
  activeDelegationHeaderForUser,
  activePersonaHeaderForUser,
} from '../utils/activePersonaStorage';
import { decodeHasuraUserIdFromAccessToken } from '../utils/jwtHasura';
import { MARKET_EXPORTS_COUNT_URL_PREFIX } from '../utils/marketCountsRequests';
import { useLoading } from '../contexts/LoadingContext';
import { useSessionAuth } from '../contexts/SessionAuthContext';
import { useTokenRefresh } from '../contexts/TokenRefreshContext';

function applyActiveContextHeaders(
  headers: InternalAxiosRequestConfig['headers'],
  token: string
) {
  const uid = decodeHasuraUserIdFromAccessToken(token);
  if (!uid) return;
  const delegation = activeDelegationHeaderForUser(uid);
  if (delegation) {
    headers['X-Active-Delegation'] = delegation;
    return;
  }
  const persona = activePersonaHeaderForUser(uid);
  if (persona) {
    headers['X-Active-Persona'] = persona;
  }
}

/** AI cleanup / assistant chat can exceed the default axios 30s timeout. */
function applyLongRunningTimeout(config: InternalAxiosRequestConfig) {
  const url = config.url ?? '';
  const method = (config.method ?? 'get').toLowerCase();
  if (method !== 'post') return;
  if (url.includes('/cleanup') || url.includes('/ai-image-cleanup')) {
    config.timeout = environment.imageCleanupRequestTimeoutMs;
    return;
  }
  if (url.includes('/assistant/chat')) {
    config.timeout = 120_000;
  }
}

async function resolveRequestToken(params: {
  getValidToken?: () => Promise<string | null>;
  getAccessToken: () => Promise<string | null>;
}): Promise<string | null> {
  if (params.getValidToken) {
    const token = await params.getValidToken();
    if (token) return token;
  }
  return params.getAccessToken();
}

/** Avoid stacking the global LoadingScreen on flows that already show inline loading. */
function shouldSkipGlobalLoadingForUrl(url: string | undefined): boolean {
  if (!url) return false;
  if (url.includes('/cleanup') || url.includes('/images/validate')) return true;
  const substrings = [
    '/track-site-event',
    '/marketplace/public-stats',
    '/admin/site-events',
    '/admin/broadcasts',
    '/admin/performance',
    '/admin/map',
    '/users/me',
    '/auth/email-availability',
    '/auth/phone-availability',
    '/pdf/shipping-labels',
    '/locations/',
    MARKET_EXPORTS_COUNT_URL_PREFIX,
    '/notifications/',
    '/assistant/chat',
    '/item-likes',
    '/ai/image-item-suggestions',
    '/ai/item-refinement-suggestions',
    '/ai/variant-suggestions',
    '/business-items/create-from-image',
    '/business-items/url-import',
    '/business-items/ai-image-cleanup',
    '/aws/presigned-url/image',
    '/business-images/bulk',
    '/orders/complete-delivery',
    '/mark-delivered',
    '/delivery-confirmation',
    '/report-delivery-problem',
    '/client-could-not-confirm',
    '/confirm-receipt',
    '/arrived',
    '/availability-check',
    '/payment-programs/schedules/focus',
    '/admin/payment-programs/assignments/progress',
  ];
  if (substrings.some((s) => url.includes(s))) return true;
  if (url.includes('disassociate-item')) return false;
  if (url.includes('/associate-item')) return true;
  return false;
}

export const useApiClient = (): AxiosInstance => {
  const { isAuthenticated, getAccessToken, logout } = useSessionAuth();

  // Get loading context - hooks must be called unconditionally
  const loadingContext = useLoading();
  const { showLoading, hideLoading } = loadingContext || {};

  // Get token refresh context - hooks must be called unconditionally
  const tokenRefreshContext = useTokenRefresh();
  const { getValidToken, refreshToken } = tokenRefreshContext || {};

  const handleTokenRefresh = useCallback(async () => {
    try {
      if (refreshToken) {
        return await refreshToken();
      }
      return await getAccessToken();
    } catch (error) {
      console.error('Token refresh failed, logging out:', error);
      await logout({ reason: 'expired' });
      throw error;
    }
  }, [refreshToken, getAccessToken, logout]);

  const apiClient = useMemo(() => {
    const instance = axios.create({
      baseURL: environment.apiUrl,
      timeout: 30000,
      withCredentials: true,
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Platform': 'web',
      },
    });

    instance.interceptors.request.use(async (config) => {
      try {
        const token = isAuthenticated
          ? await resolveRequestToken({ getValidToken, getAccessToken })
          : await getAccessToken({ refresh: false });
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
          applyActiveContextHeaders(config.headers, token);
        } else {
          config.headers['X-Hasura-Role'] = 'anonymous';
        }
      } catch (error) {
        console.error('Failed to get access token:', error);
        config.headers['X-Hasura-Role'] = 'anonymous';
      }

      applyLongRunningTimeout(config);

      if (showLoading && !shouldSkipGlobalLoadingForUrl(config.url)) {
        showLoading();
      }

      return config;
    });

    instance.interceptors.response.use(
      (response) => {
        // Hide loading on successful response
        if (hideLoading) {
          hideLoading();
        }
        // Clients see the buyer price (see utils/buyerPrices.ts).
        applyBuyerPrices(response.data);
        return response;
      },
      async (error: AxiosError) => {
        // Hide loading on error
        if (hideLoading) {
          hideLoading();
        }

        const phoneRequired = error.response?.data as
          | { code?: string; action?: string }
          | undefined;
        if (
          error.response?.status === 403 &&
          phoneRequired?.code === 'PHONE_NUMBER_REQUIRED'
        ) {
          dispatchPhoneNumberRequired(phoneRequired.action);
        }

        // Handle 401 Unauthorized errors (only for authenticated users)
        if (error.response?.status === 401 && isAuthenticated) {
          const originalRequest = error.config as (typeof error.config & { _retriedAfterRefresh?: boolean }) | undefined;
          if (originalRequest?._retriedAfterRefresh) {
            console.error('Request still unauthorized after one token refresh');
            await logout({ reason: 'expired' });
            return Promise.reject(error);
          }
          console.log('Token expired, attempting refresh...');
          try {
            const newToken = await handleTokenRefresh();

            // Retry the original request once with the refreshed token.
            if (originalRequest && newToken) {
              originalRequest._retriedAfterRefresh = true;
              originalRequest.headers.Authorization = `Bearer ${newToken}`;
              applyActiveContextHeaders(originalRequest.headers, newToken);
              return instance.request(originalRequest);
            }
          } catch (refreshError) {
            console.error('Token refresh failed:', refreshError);
            // Don't redirect here as handleTokenRefresh already handles it
            throw refreshError;
          }
        }

        return Promise.reject(error);
      }
    );

    return instance;
  }, [
    isAuthenticated,
    showLoading,
    hideLoading,
    handleTokenRefresh,
    getValidToken,
    getAccessToken,
    logout,
  ]);

  return apiClient;
};

