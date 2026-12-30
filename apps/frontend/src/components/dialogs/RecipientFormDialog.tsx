import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
  Box,
  MenuItem,
  Alert,
  Select,
  FormControl,
  InputLabel,
} from '@mui/material';
import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import PhoneInput from '../common/PhoneInput';
import type { SavedRecipient, CreateRecipientDto, UpdateRecipientDto } from '../../hooks/useRecipients';
import { useSupportedCountries } from '../../hooks/useSupportedCountries';
import { normalizeCountryIso } from '../../utils/diasporaCheckout';

/** Mobile Money markets recipients can live in; used while the country list loads. */
const DEFAULT_RECIPIENT_COUNTRIES = ['CM', 'GA', 'TG'];
const DEFAULT_RECIPIENT_COUNTRY = 'GA';


interface RecipientFormDialogProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: CreateRecipientDto | UpdateRecipientDto) => void;
  recipient?: SavedRecipient | null;
  loading?: boolean;
  /** Delivery country at checkout: preselects and locks the recipient country. */
  fulfillmentCountry?: string | null;
  /** Shown inside the dialog when saving failed. */
  errorMessage?: string | null;
}

export function recipientCountryOptions(
  countries: Array<{
    code: string;
    name: string;
    serviceStatus?: string;
    supportedPaymentMethods?: string[];
  }>
): Array<{ code: string; name: string }> {
  const capable = countries.filter((c) => {
    const code = c.code?.trim().toUpperCase();
    if (!code || !DEFAULT_RECIPIENT_COUNTRIES.includes(code)) return false;
    const active = (c.serviceStatus ?? 'active').toLowerCase() === 'active';
    const hasMoMo = (c.supportedPaymentMethods ?? []).some((m) => m !== 'stripe');
    return active || hasMoMo;
  });
  const codes = capable.length
    ? DEFAULT_RECIPIENT_COUNTRIES.filter((code) =>
        capable.some((c) => c.code.trim().toUpperCase() === code)
      )
    : DEFAULT_RECIPIENT_COUNTRIES;
  return codes.map((code) => ({
    code,
    name:
      countries.find((c) => c.code?.trim().toUpperCase() === code)?.name ?? code,
  }));
}

const RecipientFormDialog: React.FC<RecipientFormDialogProps> = ({
  open,
  onClose,
  onSave,
  recipient,
  loading,
  fulfillmentCountry,
  errorMessage,
}) => {
  const { t, i18n } = useTranslation();
  const { countries } = useSupportedCountries();
  const lockedCountry = normalizeCountryIso(fulfillmentCountry) || null;
  const options = useMemo(() => {
    const list = recipientCountryOptions(countries);
    if (lockedCountry && !list.some((c) => c.code === lockedCountry)) {
      return [...list, { code: lockedCountry, name: lockedCountry }];
    }
    return list;
  }, [countries, lockedCountry]);
  const initialCountry =
    lockedCountry ??
    (options.some((c) => c.code === DEFAULT_RECIPIENT_COUNTRY)
      ? DEFAULT_RECIPIENT_COUNTRY
      : options[0]?.code ?? DEFAULT_RECIPIENT_COUNTRY);
  const [country, setCountry] = useState(initialCountry);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notifyWhatsapp, setNotifyWhatsapp] = useState(true);

  useEffect(() => {
    if (recipient) {
      setCountry(recipient.country);
      setName(recipient.name);
      setPhone(recipient.phone);
      setNotifyWhatsapp(recipient.notify_whatsapp);
    } else {
      setCountry(initialCountry);
      setName('');
      setPhone('');
      setNotifyWhatsapp(true);
    }
  }, [recipient, open, initialCountry]);

  const countryLabel = (code: string, name: string) => {
    try {
      return new Intl.DisplayNames([i18n.language], { type: 'region' }).of(code) ?? name;
    } catch {
      return name;
    }
  };

  const handleSave = () => {
    if (recipient) {
      onSave({
        name: name.trim(),
        phone: phone.trim(),
        notify_whatsapp: notifyWhatsapp,
      } as UpdateRecipientDto);
    } else {
      onSave({
        country,
        name: name.trim(),
        phone: phone.trim(),
        notify_whatsapp: notifyWhatsapp,
      } as CreateRecipientDto);
    }
  };

  const isValid = name.trim() && phone.trim();

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {recipient
          ? t('recipients.editTitle', 'Edit Recipient')
          : t('recipients.addTitle', 'Add New Recipient')}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={3} sx={{ mt: 1 }}>
          {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
          {!recipient && (
            <FormControl fullWidth>
              <InputLabel>{t('recipients.country', 'Country')}</InputLabel>
              <Select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                label={t('recipients.country', 'Country')}
                disabled={loading || Boolean(lockedCountry)}
              >
                {options.map((c) => (
                  <MenuItem key={c.code} value={c.code}>
                    {countryLabel(c.code, c.name)} ({c.code})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}

          <TextField
            fullWidth
            required
            label={t('recipients.name', 'Full Name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={loading}
          />

          <PhoneInput
            required
            value={phone}
            onChange={(value) => setPhone(value || '')}
            label={t('recipients.phone', 'Phone Number')}
            defaultCountry={country}
            country={recipient ? undefined : country}
            disableCountrySelect={!recipient}
            disabled={loading || !!recipient}
          />

          <FormControlLabel
            control={
              <Switch
                checked={notifyWhatsapp}
                onChange={(e) => setNotifyWhatsapp(e.target.checked)}
                disabled={loading}
              />
            }
            label={
              <Box>
                <Typography variant="body2" fontWeight={500}>
                  {t('recipients.whatsapp', 'Send updates on WhatsApp')}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t(
                    'recipients.whatsappHelp',
                    'Only if they agreed to receive Rendasua WhatsApp messages about this delivery. Falls back to SMS if needed.'
                  )}
                </Typography>
              </Box>
            }
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={loading}>
          {t('common.cancel', 'Cancel')}
        </Button>
        <Button
          onClick={handleSave}
          variant="contained"
          disabled={!isValid || loading}
        >
          {t('common.save', 'Save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default RecipientFormDialog;
