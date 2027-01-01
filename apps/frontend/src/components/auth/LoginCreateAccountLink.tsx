import { Link, Typography } from '@mui/material';
import React, { useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';

export function loginSignupDestination(): string {
  const current = new URLSearchParams(window.location.search);
  const next = new URLSearchParams({ start: 'welcome' });
  for (const key of ['ref', 'referral', 'lang']) {
    const value = current.get(key);
    if (value) next.set(key, value);
  }
  return '/signup?' + next.toString();
}

export default function LoginCreateAccountLink({
  onNavigate,
  disabled = false,
  centered = false,
}: {
  onNavigate: () => void;
  disabled?: boolean;
  centered?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Typography
      variant="body2"
      color="text.secondary"
      sx={{ textAlign: centered ? 'center' : 'left', mb: centered ? 0.5 : 0 }}
    >
      {t('auth.newToRendasua', 'New to Rendasua?')}{' '}
      <Link
        component={RouterLink}
        to={loginSignupDestination()}
        state={{
          welcomeFromLogin: true,
          welcomeFromSignup: window.location.pathname === '/signup',
        }}
        data-testid="login-create-account"
        underline="always"
        aria-disabled={disabled || undefined}
        onClick={(e: React.MouseEvent) => {
          if (disabled) {
            e.preventDefault();
            return;
          }
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          onNavigate();
        }}
        sx={{ fontWeight: 700, display: 'inline-block', py: 0.25 }}
      >
        {t('auth.createAccountLink', 'Create an account')}
      </Link>
    </Typography>
  );
}

let openLoginDialogs = 0;
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Keep the floating support button from covering the login submit button. */
export function useHideSupportWhileLoginOpen(open: boolean) {
  useEffect(() => {
    if (!open) return;
    openLoginDialogs += 1;
    emit();
    return () => {
      openLoginDialogs -= 1;
      emit();
    };
  }, [open]);
}

export function useIsLoginDialogOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => openLoginDialogs > 0,
    () => false
  );
}
