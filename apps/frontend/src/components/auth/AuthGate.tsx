import { postLoginDestination } from '../../utils/marketingRoutes';
import CloseRounded from '@mui/icons-material/CloseRounded';
import FavoriteBorderRounded from '@mui/icons-material/FavoriteBorderRounded';
import LockOutlined from '@mui/icons-material/LockOutlined';
import LoginRounded from '@mui/icons-material/LoginRounded';
import PanToolAltOutlined from '@mui/icons-material/PanToolAltOutlined';
import ShoppingBagOutlined from '@mui/icons-material/ShoppingBagOutlined';
import {
  Box,
  Dialog,
  Drawer,
  IconButton,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth0 } from '@auth0/auth0-react';
import { useAuthGateOtp } from '../../hooks/useAuthGateOtp';
import { useAuthFunnelTracking } from '../../hooks/useAuthFunnelTracking';
import type {
  AuthGateAuthSuccessMeta,
  AuthGateIntent,
  AuthGateStep,
} from '../../types/authGate';
import { getAuthGateContextCopy } from '../../utils/authGateContextCopy';
import { authorizationParamsWithActivePersona } from '../../utils/activePersonaStorage';
import {
  buildAuthGateIdentifierKey,
  clearAuthGateLockout,
  readActiveAuthGateLockout,
  readAuthGateLockout,
  writeAuthGateLockout,
} from '../../utils/authGateLockoutStorage';
import AuthGateCodeStep from './AuthGateCodeStep';
import AuthGateFinishStep from './AuthGateFinishStep';
import AuthGateIdentifierStep from './AuthGateIdentifierStep';
import AuthGateLockoutStep from './AuthGateLockoutStep';
import WebSocialSignInError from './WebSocialSignInError';
import LoginCreateAccountLink, { useHideSupportWhileLoginOpen } from './LoginCreateAccountLink';

export interface AuthGateProps {
  open: boolean;
  step: AuthGateStep;
  intent: AuthGateIntent | null;
  onStepChange: (step: AuthGateStep) => void;
  onDismiss: () => void;
  onAuthSuccess: (
    session: {
      access_token: string;
      id_token?: string;
      token_type: string;
      expires_in: number;
    },
    meta?: AuthGateAuthSuccessMeta
  ) => void;
}

function ContextIcon({ context }: { context: AuthGateIntent['context'] }) {
  if (context === 'favorites') return <FavoriteBorderRounded color="error" />;
  if (context === 'checkout') return <LockOutlined color="primary" />;
  if (context === 'interest') return <PanToolAltOutlined color="primary" />;
  if (context === 'foods_cart') return <ShoppingBagOutlined color="primary" />;
  return <LoginRounded color="primary" />;
}

const AuthGate: React.FC<AuthGateProps> = ({
  open,
  step,
  intent,
  onStepChange,
  onDismiss,
  onAuthSuccess,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  useHideSupportWhileLoginOpen(open);
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const funnel = useAuthFunnelTracking('auth_gate');
  const otp = useAuthGateOtp();
  const { loginWithRedirect } = useAuth0();
  const verifyRef = useRef(otp.verifyOtp);
  verifyRef.current = otp.verifyOtp;
  const finishRef = useRef(otp.finishAccount);
  finishRef.current = otp.finishAccount;
  const [finishFlowId, setFinishFlowId] = useState<string | null>(null);
  const [persistedLockoutUntilMs, setPersistedLockoutUntilMs] = useState<
    number | null
  >(null);
  const [activeIdentifierKey, setActiveIdentifierKey] = useState('');
  const lockoutTrackedUntilRef = useRef<number | null>(null);

  const { resetFlow } = otp;
  useEffect(() => {
    if (!open) {
      resetFlow();
      setFinishFlowId(null);
      setPersistedLockoutUntilMs(null);
      setActiveIdentifierKey('');
      lockoutTrackedUntilRef.current = null;
      return;
    }
    const stored = readActiveAuthGateLockout();
    if (stored) {
      setActiveIdentifierKey(stored.identifierKey);
      setPersistedLockoutUntilMs(stored.lockedUntilMs);
      onStepChange('locked');
    }
  }, [open, onStepChange, resetFlow]);

  const copy = getAuthGateContextCopy(intent?.context ?? 'generic');
  const isGeneric = !intent || intent.context === 'generic';

  const effectiveLockoutUntilMs = useMemo(() => {
    const candidates = [
      persistedLockoutUntilMs,
      otp.lockoutUntilMs,
    ].filter((v): v is number => typeof v === 'number' && v > Date.now());
    if (!candidates.length) return null;
    return Math.max(...candidates);
  }, [otp.lockoutUntilMs, persistedLockoutUntilMs]);

  useEffect(() => {
    if (!effectiveLockoutUntilMs || !activeIdentifierKey) return;
    writeAuthGateLockout(activeIdentifierKey, effectiveLockoutUntilMs);
  }, [activeIdentifierKey, effectiveLockoutUntilMs]);

  const isInitialStep =
    !(step === 'locked' && effectiveLockoutUntilMs) &&
    !(step === 'finish' && finishFlowId) &&
    (step === 'identifier' || !otp.flow);
  useEffect(() => {
    if (!effectiveLockoutUntilMs) return;
    if (step !== 'locked' && step !== 'finish') onStepChange('locked');
    if (lockoutTrackedUntilRef.current === effectiveLockoutUntilMs) return;
    lockoutTrackedUntilRef.current = effectiveLockoutUntilMs;
    funnel.trackAuthLocked(intent?.entry ?? 'auth_gate', 'inapp');
  }, [effectiveLockoutUntilMs, funnel, intent?.entry, onStepChange, step]);

  const applyIdentifierKey = useCallback((payload: {
    email?: string;
    phone_number?: string;
  }) => {
    const key = buildAuthGateIdentifierKey(payload);
    setActiveIdentifierKey(key);
    const stored = readAuthGateLockout(key);
    if (stored) setPersistedLockoutUntilMs(stored.lockedUntilMs);
  }, []);

  const handleVerify = useCallback(
    async (code: string) => {
      const result = await verifyRef.current(code);
      if (result.ok && result.session) {
        onAuthSuccess(result.session);
        return true;
      }
      if (result.finishAccount && result.flowId) {
        setFinishFlowId(result.flowId);
        onStepChange('finish');
        return true;
      }
      return false;
    },
    [onAuthSuccess, onStepChange]
  );

  const handleFinish = useCallback(
    async (payload: {
      first_name: string;
      last_name: string;
      accept_terms: boolean;
    }) => {
      if (!finishFlowId) return;
      const result = await finishRef.current({
        flowId: finishFlowId,
        ...payload,
      });
      if (result.ok && result.session) {
        onAuthSuccess(result.session);
      }
    },
    [finishFlowId, onAuthSuccess]
  );

  const handleStart = useCallback(
    async (payload: { email?: string; phone_number?: string }) => {
      applyIdentifierKey(payload);
      const ok = await otp.startFlow(payload);
      if (ok) onStepChange('code');
    },
    [applyIdentifierKey, onStepChange, otp]
  );

  const handleUseDifferentIdentifier = useCallback(() => {
    if (activeIdentifierKey) clearAuthGateLockout(activeIdentifierKey);
    setPersistedLockoutUntilMs(null);
    otp.clearLockout();
    otp.resetFlow();
    onStepChange('identifier');
  }, [activeIdentifierKey, onStepChange, otp]);

  /** #338 soak: hand off to Auth0 Universal Login (password) and come back here. */
  const handleUniversalLoginFallback = useCallback(async () => {
    funnel.trackUlFallbackUsed(intent?.entry ?? 'auth_gate');
    await loginWithRedirect({
      authorizationParams: authorizationParamsWithActivePersona(),
      appState: {
        returnTo: postLoginDestination(
          window.location.pathname + window.location.search
        ),
      },
    });
  }, [funnel, intent?.entry, loginWithRedirect]);

  const body = (() => {
    if (step === 'locked' && effectiveLockoutUntilMs) {
      return (
        <AuthGateLockoutStep
          lockedUntilMs={effectiveLockoutUntilMs}
          onUseDifferentIdentifier={handleUseDifferentIdentifier}
        />
      );
    }
    if (step === 'finish' && finishFlowId) {
      return (
        <AuthGateFinishStep
          busy={otp.busy}
          error={otp.error}
          onClearError={() => otp.setError(null)}
          onSubmit={handleFinish}
        />
      );
    }
    if (step === 'identifier' || !otp.flow) {
      return (
        <AuthGateIdentifierStep
          disabled={otp.busy}
          error={otp.error}
          onClearError={() => otp.setError(null)}
          onValidationError={(msg) => otp.setError(msg)}
          onSubmit={handleStart}
          onUniversalLoginFallback={handleUniversalLoginFallback}
          returnTo={postLoginDestination(
            window.location.pathname + window.location.search
          )}
        />
      );
    }
    if (effectiveLockoutUntilMs) {
      return (
        <AuthGateLockoutStep
          lockedUntilMs={effectiveLockoutUntilMs}
          onUseDifferentIdentifier={handleUseDifferentIdentifier}
        />
      );
    }
    return (
      <AuthGateCodeStep
        flow={otp.flow}
        busy={otp.busy}
        error={otp.error}
        onClearError={() => otp.setError(null)}
        onBack={() => {
          otp.resetFlow();
          onStepChange('identifier');
        }}
        onResend={() => void otp.resendFlow()}
        onVerify={handleVerify}
      />
    );
  })();

  const shell = (
    <Stack spacing={1.5} sx={{ px: 2.5, pt: 1, pb: 2.5 }}>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
        <IconButton aria-label={t('common.close', 'Close')} onClick={onDismiss} size="small">
          <CloseRounded />
        </IconButton>
      </Box>
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        {!isGeneric && (
            <Box
              sx={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                bgcolor: 'action.hover',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ContextIcon context={intent?.context ?? 'generic'} />
            </Box>
        )}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h6" fontWeight={800}>
            {isGeneric ? t('auth.login', 'Login') : t(copy.titleKey, copy.titleDefault)}
          </Typography>
          {isGeneric ? (
            <Typography variant="body2" color="text.secondary">
              {t('auth.welcomeBack', 'Welcome back')}
            </Typography>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t(copy.bodyKey, copy.bodyDefault)}
            </Typography>
          )}
          {isInitialStep && <LoginCreateAccountLink onNavigate={onDismiss} disabled={otp.busy} />}
        </Box>
      </Stack>
      <WebSocialSignInError />
      {body}
    </Stack>
  );

  if (isMobile) {
    return (
      <Drawer
        anchor="bottom"
        open={open}
        onClose={onDismiss}
        ModalProps={{ keepMounted: true }}
        PaperProps={{
          sx: {
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            maxWidth: 480,
            mx: 'auto',
          },
        }}
      >
        {shell}
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onClose={onDismiss} maxWidth="xs" fullWidth>
      {shell}
    </Dialog>
  );
};

export default AuthGate;
