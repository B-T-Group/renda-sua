import {
  Alert,
  Button,
  Card,
  CardContent,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../hooks/useApiClient';

type TaxProfile = { is_tax_exempt: boolean; gst_number: string | null; qst_number: string | null };

/** Tax settings for the business: exempt toggle and optional GST/QST registration numbers. */
export const BusinessTaxProfileCard: React.FC = () => {
  const { t } = useTranslation();
  const apiClient = useApiClient();
  const [loaded, setLoaded] = useState<TaxProfile | null>(null);
  const [exempt, setExempt] = useState(false);
  const [gst, setGst] = useState('');
  const [qst, setQst] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<'saved' | 'failed' | null>(null);

  const apply = useCallback((p: TaxProfile) => {
    setLoaded(p);
    setExempt(p.is_tax_exempt);
    setGst(p.gst_number ?? '');
    setQst(p.qst_number ?? '');
  }, []);

  useEffect(() => {
    if (!apiClient) return;
    let live = true;
    apiClient
      .get<{ taxProfile?: TaxProfile }>('/businesses/me/tax-profile')
      .then(({ data }) => {
        if (live && data.taxProfile) apply(data.taxProfile);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [apiClient, apply]);

  const dirty =
    loaded != null &&
    (exempt !== loaded.is_tax_exempt ||
      gst.trim() !== (loaded.gst_number ?? '') ||
      qst.trim() !== (loaded.qst_number ?? ''));

  const save = useCallback(async () => {
    if (!apiClient) return;
    setSaving(true);
    setStatus(null);
    try {
      const { data } = await apiClient.patch<{ taxProfile?: TaxProfile }>('/businesses/me/tax-profile', {
        is_tax_exempt: exempt,
        gst_number: gst.trim(),
        qst_number: qst.trim(),
      });
      if (!data.taxProfile) throw new Error('save_failed');
      apply(data.taxProfile);
      setStatus('saved');
    } catch {
      setStatus('failed');
    } finally {
      setSaving(false);
    }
  }, [apiClient, apply, exempt, gst, qst]);

  if (!loaded) return null;

  return (
    <Card variant="outlined" data-testid="business-tax-profile-card">
      <CardContent sx={{ p: 2 }}>
        <Typography
          variant="subtitle2"
          color="text.secondary"
          sx={{ textTransform: 'uppercase', letterSpacing: '0.05em', mb: 1 }}
        >
          {t('profile.taxProfile.title', 'Sales tax')}
        </Typography>
        <Stack spacing={2}>
          <Stack direction="row" alignItems="center" spacing={2}>
            <Stack sx={{ flex: 1 }}>
              <Typography variant="subtitle1" fontWeight={600}>
                {t('profile.taxProfile.exempt', 'Tax exempt')}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t(
                  'profile.taxProfile.exemptHint',
                  "Turn on if you don't charge sales tax on your items. Buyers won't pay item tax and you earn only your price. Rendasua's own fees are still taxed."
                )}
              </Typography>
            </Stack>
            <FormControlLabel
              sx={{ m: 0 }}
              label=""
              control={
                <Switch
                  checked={exempt}
                  onChange={(e) => {
                    setExempt(e.target.checked);
                    setStatus(null);
                  }}
                  inputProps={{ 'aria-label': t('profile.taxProfile.exempt', 'Tax exempt') }}
                />
              }
            />
          </Stack>
          <TextField
            size="small"
            fullWidth
            label={t('profile.taxProfile.gst', 'GST number (optional)')}
            value={gst}
            onChange={(e) => {
              setGst(e.target.value);
              setStatus(null);
            }}
            inputProps={{ maxLength: 30 }}
          />
          <TextField
            size="small"
            fullWidth
            label={t('profile.taxProfile.qst', 'QST number (optional)')}
            value={qst}
            onChange={(e) => {
              setQst(e.target.value);
              setStatus(null);
            }}
            inputProps={{ maxLength: 30 }}
            helperText={t(
              'profile.taxProfile.numbersHint',
              'Numbers are printed on your buyer receipts and order statements. Changes apply to new orders.'
            )}
          />
          {status ? (
            <Alert severity={status === 'saved' ? 'success' : 'error'}>
              {status === 'saved'
                ? t('profile.taxProfile.saved', 'Saved. New orders will use these settings.')
                : t('profile.taxProfile.saveFailed', 'Could not save. Please try again.')}
            </Alert>
          ) : null}
          <Button
            variant="contained"
            onClick={() => void save()}
            disabled={saving || !dirty}
            sx={{ alignSelf: 'flex-start', minHeight: 40 }}
          >
            {t('common.save')}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
};
