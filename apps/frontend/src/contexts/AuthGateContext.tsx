import { useSnackbar } from 'notistack';
import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useSessionAuth } from './SessionAuthContext';
import { useClientFlags } from '../hooks/useClientFlags';
import { useAuthFunnelTracking } from '../hooks/useAuthFunnelTracking';
import { completeAuthIntentFromPendingStorage } from '../utils/authFunnelTracking';
import AuthGate from '../components/auth/AuthGate';
import { webSocialSignIn } from '../utils/webSocialSignIn';
import { useNavigate } from 'react-router-dom';
import {
  isMarketingPath,
  postLoginDestination,
} from '../utils/marketingRoutes';
import type {
  AuthGateAuthSuccessMeta,
  AuthGateIntent,
  AuthGateStep,
} from '../types/authGate';
import {
  getAuthGateIntentErrorMessage,
  getAuthGateSuccessToast,
} from '../utils/authGateIntentMessages';
import {
  markPasswordSignInTipShown,
  shouldShowPasswordSignInTip,
} from '../utils/authGatePasswordTip';
import { decodeAuth0SubFromToken } from '../utils/jwtHasura';

type AuthGateContextValue = {
  flagOn: boolean;
  requireAuth: (intent: AuthGateIntent) => Promise<boolean>;
  openGenericGate: () => void;
};

const AuthGateContext = createContext<AuthGateContextValue | null>(null);

export const AuthGateProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { isAuthenticated, setPasswordlessSession, user } = useSessionAuth();
  const navigate = useNavigate();
  const { flags } = useClientFlags();
  const flagOn = flags.auth_web_inapp_gates ?? false;
  const funnel = useAuthFunnelTracking('auth_gate');
  const { enqueueSnackbar } = useSnackbar();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<AuthGateStep>('identifier');
  const [intent, setIntent] = useState<AuthGateIntent | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);
  const intentRanRef = useRef(false);

  const settle = useCallback((value: boolean) => {
    resolverRef.current?.(value);
    resolverRef.current = null;
  }, []);

  const dismiss = useCallback(
    (entry: string, gateStep?: AuthGateStep) => {
      if (flagOn) funnel.trackAuthGateDismissed(entry, 'inapp', gateStep);
      setOpen(false);
      setIntent(null);
      setStep('identifier');
      intentRanRef.current = false;
      settle(false);
    },
    [flagOn, funnel, settle]
  );

  const runIntentOnce = useCallback(
    async (active: AuthGateIntent | null) => {
      if (!active?.run || intentRanRef.current) return;
      intentRanRef.current = true;
      try {
        await active.run();
        const toast = getAuthGateSuccessToast(active.context);
        if (toast) {
          enqueueSnackbar(t(toast.key, toast.defaultValue), {
            variant: 'success',
          });
        }
      } catch (error: unknown) {
        enqueueSnackbar(getAuthGateIntentErrorMessage(error, t), {
          variant: 'error',
        });
      }
    },
    [enqueueSnackbar, t]
  );

  const completeSuccess = useCallback(
    async (active: AuthGateIntent | null) => {
      const startedAt = window.location.pathname + window.location.search;
      const startedOnMarketing = isMarketingPath(window.location.pathname);
      await runIntentOnce(active);
      const stillThere =
        window.location.pathname + window.location.search === startedAt;
      if (startedOnMarketing && stillThere && !active?.run) {
        navigate(postLoginDestination(startedAt), { replace: true });
      }
      void completeAuthIntentFromPendingStorage(user?.sub);
      setOpen(false);
      setIntent(null);
      setStep('identifier');
      settle(true);
    },
    [navigate, runIntentOnce, settle, user?.sub]
  );

  const requireAuth = useCallback(
    (nextIntent: AuthGateIntent): Promise<boolean> => {
      if (isAuthenticated) {
        return runIntentOnce(nextIntent).then(() => true);
      }
      if (!flagOn) return Promise.resolve(false);
      intentRanRef.current = false;
      setIntent(nextIntent);
      setStep('identifier');
      setOpen(true);
      funnel.trackAuthGateShown(nextIntent.entry, 'inapp');
      return new Promise<boolean>((resolve) => {
        resolverRef.current = resolve;
      });
    },
    [flagOn, funnel, isAuthenticated, runIntentOnce]
  );

  const openGenericGate = useCallback(() => {
    void requireAuth({ context: 'generic', entry: 'otp_auth_page' });
  }, [requireAuth]);

  const value = useMemo(
    () => ({ flagOn, requireAuth, openGenericGate }),
    [flagOn, openGenericGate, requireAuth]
  );

  return (
    <AuthGateContext.Provider value={value}>
      {children}
      {flagOn && (
        <AuthGate
          open={open}
          step={step}
          intent={intent}
          onStepChange={setStep}
          onDismiss={() => {
              webSocialSignIn.clearError();
              dismiss(intent?.entry ?? 'auth_gate', step);
            }}
          onAuthSuccess={(session, meta?: AuthGateAuthSuccessMeta) => {
            setPasswordlessSession(session);
            if (meta?.usedPassword) {
              funnel.trackAuthPasswordUsed(intent?.entry ?? 'auth_gate', 'inapp');
              const sub = session.id_token
                ? decodeAuth0SubFromToken(session.id_token)
                : undefined;
              if (sub && shouldShowPasswordSignInTip(sub)) {
                enqueueSnackbar(
                  t(
                    'auth.gate.passwordTip',
                    'Tip: next time, skip the password and get a code instead.'
                  ),
                  { variant: 'info' }
                );
                markPasswordSignInTipShown(sub);
              }
            }
            void completeSuccess(intent);
          }}
        />
      )}
    </AuthGateContext.Provider>
  );
};

/** Like useAuthGate, but returns null outside AuthGateProvider (tests, isolated trees). */
export function useOptionalAuthGate(): AuthGateContextValue | null {
  return useContext(AuthGateContext);
}

export function useAuthGate(): AuthGateContextValue {
  const ctx = useContext(AuthGateContext);
  if (!ctx) {
    throw new Error('useAuthGate must be used within AuthGateProvider');
  }
  return ctx;
}
