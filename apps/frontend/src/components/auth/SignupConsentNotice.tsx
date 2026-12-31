import { Link, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';

export default function SignupConsentNotice() {
  const { i18n } = useTranslation();
  const fr = i18n?.language?.toLowerCase().startsWith('fr');
  return (
    <Typography
      variant="caption"
      color="text.secondary"
      align="center"
      display="block"
      data-testid="signup-consent-notice"
      sx={{ mt: 1.5, mb: 1, lineHeight: 1.5 }}
    >
      {fr ? 'En continuant, vous acceptez nos ' : 'By continuing, you agree to our '}
      <Link href="/terms" target="_blank" rel="noopener" color="primary" underline="always">
        {fr ? 'Conditions d’utilisation' : 'Terms'}
      </Link>
      {fr ? ' et notre ' : ' and '}
      <Link href="/privacy" target="_blank" rel="noopener" color="primary" underline="always">
        {fr ? 'Politique de confidentialité' : 'Privacy Policy'}
      </Link>
    </Typography>
  );
}
