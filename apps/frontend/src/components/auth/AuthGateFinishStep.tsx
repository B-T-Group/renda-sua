import {
  Alert,
  Button,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SignupConsentNotice from './SignupConsentNotice';

export interface AuthGateFinishStepProps {
  busy: boolean;
  error: string | null;
  onClearError: () => void;
  onSubmit: (payload: {
    first_name: string;
    last_name: string;
    accept_terms: boolean;
  }) => void | Promise<void>;
}

const AuthGateFinishStep: React.FC<AuthGateFinishStepProps> = ({
  busy,
  error,
  onClearError,
  onSubmit,
}) => {
  const { t, i18n } = useTranslation();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');

  const firstTrim = useMemo(() => firstName.trim(), [firstName]);
  const lastTrim = useMemo(() => lastName.trim(), [lastName]);
  const canSubmit = Boolean(firstTrim && lastTrim && !busy);

  return (
    <Stack spacing={2}>
      <Typography variant="subtitle1" fontWeight={700}>
        {t('auth.gate.finish.title', 'Finish your account')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {i18n?.language?.toLowerCase().startsWith('fr')
          ? 'Ajoutez votre nom pour continuer.'
          : 'Add your name to continue.'}
      </Typography>
      {error ? (
        <Alert severity="error" onClose={onClearError}>
          {error}
        </Alert>
      ) : null}
      <TextField
        label={t('auth.gate.finish.firstName', 'First name')}
        value={firstName}
        onChange={(e) => setFirstName(e.target.value)}
        autoComplete="given-name"
        disabled={busy}
        fullWidth
        size="small"
      />
      <TextField
        label={t('auth.gate.finish.lastName', 'Last name')}
        value={lastName}
        onChange={(e) => setLastName(e.target.value)}
        autoComplete="family-name"
        disabled={busy}
        fullWidth
        size="small"
      />
      <Button
        variant="contained"
        fullWidth
        disabled={!canSubmit}
        onClick={() =>
          void onSubmit({
            first_name: firstTrim,
            last_name: lastTrim,
            accept_terms: true,
          })
        }
      >
        {t('auth.gate.finish.continue', 'Continue')}
      </Button>
      <SignupConsentNotice />
    </Stack>
  );
};

export default AuthGateFinishStep;
