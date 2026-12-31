import { Alert } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  useWebSocialSignIn,
  webSocialSignIn,
} from '../../utils/webSocialSignIn';

export default function WebSocialSignInError() {
  const { error } = useWebSocialSignIn();
  const { i18n } = useTranslation();
  if (!error) return null;
  const fr = i18n?.language?.toLowerCase().startsWith('fr');
  return (
    <Alert
      severity="error"
      onClose={() => webSocialSignIn.clearError()}
      data-testid="web-social-login-error"
    >
      {fr
        ? 'La connexion sociale a échoué ou a été annulée. Veuillez réessayer.'
        : 'Social sign-in failed or was cancelled. Please try again.'}
    </Alert>
  );
}
