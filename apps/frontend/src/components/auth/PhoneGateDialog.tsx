import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useApiClient } from '../../hooks/useApiClient';
import { useLoginPhoneEntry } from '../../hooks/useLoginPhoneEntry';
import { capturePostHogEvent } from '../../utils/posthog';
import {
  PHONE_GATE_EVENT,
  type PhoneGateTrigger,
} from '../../utils/socialAuthApi';
import CountryPhoneNumberInput from '../common/CountryPhoneNumberInput';

export const PhoneGateDialog: React.FC = () => {
  const { i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const apiClient = useApiClient();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [trigger, setTrigger] = useState<PhoneGateTrigger>('order');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [code, setCode] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phoneTaken, setPhoneTaken] = useState(false);

  const phone = useLoginPhoneEntry();

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ trigger?: PhoneGateTrigger }>).detail;
      const nextTrigger = detail?.trigger || 'order';
      setTrigger(nextTrigger);
      setStep('phone');
      setCode('');
      setError(null);
      setPhoneTaken(false);
      setOpen(true);
      capturePostHogEvent?.('auth_phone_gate_shown', {
        trigger: nextTrigger,
        platform: 'web',
      });
    };
    window.addEventListener(PHONE_GATE_EVENT, handler);
    return () => window.removeEventListener(PHONE_GATE_EVENT, handler);
  }, []);

  const handleClose = useCallback(() => {
    if (submitting) return;
    capturePostHogEvent?.('auth_phone_gate_skipped', { trigger, platform: 'web' });
    setOpen(false);
  }, [submitting, trigger]);

  const handleSendCode = async () => {
    if (!phone.e164) {
      phone.setShowError(true);
      return;
    }
    setError(null);
    setPhoneTaken(false);
    setSubmitting(true);
    try {
      const { data } = await apiClient.post('/users/me/phone/verification/start', {
        phone_number: phone.e164,
      });
      if (data?.alreadyVerified) {
        capturePostHogEvent?.('auth_phone_gate_completed', { trigger, platform: 'web' });
        setOpen(false);
        return;
      }
      setMaskedPhone(data?.maskedPhone || phone.e164);
      setStep('code');
    } catch (err: any) {
      const status = err?.response?.status;
      const errCode = err?.response?.data?.code;
      if (status === 409 || errCode === 'PHONE_TAKEN' || errCode === 'PHONE_ALREADY_IN_USE') {
        setPhoneTaken(true);
        setError(
          isFr
            ? 'Ce numéro appartient déjà à un autre compte.'
            : 'This phone number already belongs to another account.'
        );
      } else {
        setError(
          err?.response?.data?.error ||
            (isFr
              ? 'Impossible d’envoyer le code SMS. Veuillez réessayer.'
              : 'Could not send SMS code. Please try again.')
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.e164 || code.trim().length < 4) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiClient.post('/users/me/phone/verification/confirm', {
        phone_number: phone.e164,
        code: code.trim(),
      });
      capturePostHogEvent?.('auth_phone_gate_completed', { trigger, platform: 'web' });
      setOpen(false);
    } catch (err: any) {
      setError(
        err?.response?.data?.error ||
          (isFr
            ? 'Code invalide ou expiré. Veuillez réessayer.'
            : 'Invalid or expired code. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 700 }}>
        {isFr ? 'Vérifiez votre numéro de téléphone' : 'Verify your phone number'}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {isFr
              ? 'Ajoutez un numéro vérifié pour continuer. Utilisez un numéro WhatsApp pour recevoir les mises à jour de commande.'
              : 'Add a verified phone number to continue. Use a WhatsApp number to receive order updates.'}
          </Typography>

          {error && <Alert severity="error">{error}</Alert>}

          {phoneTaken && (
            <Button
              variant="outlined"
              onClick={() => {
                setOpen(false);
                navigate('/auth/login');
              }}
            >
              {isFr ? 'Se connecter plutôt' : 'Log in instead'}
            </Button>
          )}

          {step === 'phone' ? (
            <>
              <CountryPhoneNumberInput
                countryCode={phone.countryCode}
                onCountryCodeChange={phone.setCountryCode}
                nationalNumber={phone.nationalNumber}
                onNationalNumberChange={phone.setNationalNumber}
                countryLabel={isFr ? 'Pays' : 'Country'}
                phoneLabel={isFr ? 'Numéro de téléphone' : 'Phone number'}
                invalidPhoneMessage={
                  isFr
                    ? 'Veuillez entrer un numéro de téléphone valide.'
                    : 'Please enter a valid phone number.'
                }
                isPhoneValid={!phone.showError || Boolean(phone.e164)}
                disabled={submitting}
              />
              <Button
                variant="contained"
                fullWidth
                disabled={submitting}
                onClick={handleSendCode}
              >
                {isFr ? 'Envoyer le code SMS' : 'Send SMS code'}
              </Button>
            </>
          ) : (
            <Stack spacing={2} component="form" onSubmit={handleVerifyCode}>
              <Typography variant="caption" color="text.secondary">
                {isFr
                  ? `Code envoyé au ${maskedPhone}`
                  : `Code sent to ${maskedPhone}`}
              </Typography>
              <TextField
                label={isFr ? 'Code à 4 chiffres' : '4-digit code'}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                inputProps={{ inputMode: 'numeric', maxLength: 8 }}
                fullWidth
                autoFocus
              />
              <Button
                type="submit"
                variant="contained"
                fullWidth
                disabled={submitting || code.length < 4}
              >
                {isFr ? 'Confirmer le numéro' : 'Confirm phone number'}
              </Button>
            </Stack>
          )}

          <Button variant="text" color="inherit" onClick={handleClose} disabled={submitting}>
            {isFr ? 'Plus tard' : 'Later'}
          </Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
};

export default PhoneGateDialog;


