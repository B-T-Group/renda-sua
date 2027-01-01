import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Radio,
  Stack,
  Typography,
} from '@mui/material';
import {
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import { isActivePhoneCountry } from '../../constants/activeCountries';
import { useApiClient } from '../../hooks/useApiClient';
import type { OrderData } from '../../hooks/useOrderById';
import {
  deferredPaymentDeadline,
  deferredPaymentPhone,
  deferredRetryError,
  isAwaitingDeferredPayment,
} from '../../utils/deferredPayment';
import { canClientPayDoorstep } from '../../utils/doorstepPayment';
import { maskPhoneE164 } from '../../utils/maskPhoneE164';
import { buildMomoAwaitingPaymentTo } from '../../utils/momoAwaitingPaymentNav';
import {
  formatPayByTime,
  payAfterPayByDeadline,
} from '../../utils/payAfterConfirm';
import CountryPhoneNumberInput from '../common/CountryPhoneNumberInput';

function newKey(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return (
    'pay-' +
    Date.now().toString(36) +
    '-' +
    Math.random().toString(36).slice(2, 12)
  );
}

export function ClientPayNowAction({
  order,
  onRefetch,
}: {
  order: OrderData;
  onRefetch: () => void | Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const lock = useRef(false);
  const uncertain = useRef<{ key: string; phone?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<string[]>([]);
  const [loadingPhones, setLoadingPhones] = useState(false);
  const [national, setNational] = useState('');
  const orderCountry = order.business_location?.address?.country?.toUpperCase();
  const [country, setCountry] = useState(
    isActivePhoneCountry(orderCountry) ? String(orderCountry) : 'CM'
  );
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const doorstep = order.payment_method === 'cash_at_delivery';
  const bannerDeadline = doorstep ? null : payAfterPayByDeadline(order);
  const deadline = doorstep
    ? null
    : deferredPaymentDeadline(order, bannerDeadline);
  const deadlineMs = deadline?.getTime();
  const expired = deadlineMs != null && now >= deadlineMs;

  useEffect(() => {
    if (deadlineMs == null) return;
    const left = deadlineMs - Date.now();
    if (left <= 0) return;
    const id = setTimeout(
      () => setNow(Date.now()),
      Math.min(left + 50, 2_147_000_000)
    );
    return () => clearTimeout(id);
  }, [deadlineMs]);

  const initialPhone = deferredPaymentPhone(order);
  const phone = chosen || initialPhone;
  const parsed = national
    ? parsePhoneNumberFromString(national, country as CountryCode)
    : undefined;
  const newValid = Boolean(
    parsed?.isValid() && (!parsed.country || parsed.country === country)
  );

  const openChooser = async () => {
    setOpen(true);
    setNational('');
    setLoadingPhones(true);
    try {
      const res = await api.get('/mobile-payment-phones');
      const phones = res.data?.data?.phones;
      setSaved(
        Array.isArray(phones)
          ? phones
              .map((p: { phone_e164: string }) => p.phone_e164)
              .filter(Boolean)
          : []
      );
    } catch {
      setSaved([]);
    } finally {
      setLoadingPhones(false);
    }
  };

  const choose = (value: string) => {
    setChosen(value);
    setOpen(false);
    setError(null);
  };

  const pay = async () => {
    if (lock.current) return;
    if (deadlineMs != null && Date.now() >= deadlineMs) {
      setNow(Date.now());
      return;
    }
    if (
      doorstep
        ? !canClientPayDoorstep(order)
        : !isAwaitingDeferredPayment(order)
    )
      return;
    if (!phone) {
      void openChooser();
      return;
    }
    lock.current = true;
    setBusy(true);
    setError(null);
    const explicitPhone =
      chosen && chosen !== initialPhone ? chosen : undefined;
    const previous = uncertain.current;
    const key =
      previous && previous.phone === explicitPhone ? previous.key : newKey();
    try {
      let result: any;
      try {
        if (!api) throw new Error(t('orders.payNowDeferred.error'));
        const response = await api.post(
          '/orders/' +
            order.id +
            (doorstep ? '/client-cash-delivery-payment' : '/retry-payment'),
          {
            idempotency_key: key,
            ...(explicitPhone ? { phone_number: explicitPhone } : {}),
          }
        );
        result = response.data;
      } catch (e: any) {
        const status = e?.response?.status;
        if (status == null || status >= 500) {
          uncertain.current = { key, phone: explicitPhone };
        } else {
          uncertain.current = null;
        }
        throw e;
      }
      uncertain.current = null;
      if (!result?.success) {
        setError(result?.message || t('orders.payNowDeferred.error'));
        return;
      }
      if (result.result === 'paid' || result.result === 'wallet') {
        enqueueSnackbar(
          result.result === 'wallet'
            ? t(
                'orders.payNowDeferred.wallet',
                'Paid from your Rendasua wallet.'
              )
            : t('orders.payNowDeferred.paid', 'Payment received.'),
          { variant: 'success' }
        );
        await onRefetch();
        return;
      }
      navigate(
        buildMomoAwaitingPaymentTo({
          orderIds: [order.id],
          phoneE164: phone,
          source: 'retry',
          orderNumbers: [order.order_number],
          deferredPayment: true,
          ...(doorstep
            ? {
                doorstepPayment: true,
                ...(explicitPhone ? { doorstepCustomPhone: true } : {}),
                phoneMasked: result.phone_masked || undefined,
              }
            : {}),
        })
      );
    } catch (e: any) {
      const data = e?.response?.data;
      const mapped = deferredRetryError(data);
      const message =
        typeof data?.message === 'string' ? data.message : e?.message;
      setError(
        mapped.key
          ? t('orders.payNowDeferred.' + mapped.key)
          : message || t('orders.payNowDeferred.error')
      );
      if (mapped.refresh) void onRefetch();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  if (expired) {
    return bannerDeadline ? null : (
      <Alert severity="warning">{t('orders.payNowDeferred.expired')}</Alert>
    );
  }

  const choices = Array.from(
    new Set([initialPhone, phone, ...saved].filter((p): p is string => !!p))
  );

  return (
    <Stack spacing={1.5} data-testid="client-pay-now-card">
      {doorstep && order.cash_delivery_pending_mobile_payment ? (
        <Alert severity="info">
          {t(
            'orders.doorstepPayment.pending',
            'A Mobile Money payment request is waiting for your approval on your phone.'
          )}
        </Alert>
      ) : null}
      {!bannerDeadline && deadline ? (
        <Typography variant="body2">
          {t('orders.payNowDeferred.payBy', 'Pay by {{time}}.', {
            time: formatPayByTime(
              deadline,
              i18n.language,
              new Date(now),
              t('orders.payAfterConfirm.tomorrow', 'tomorrow')
            ),
            interpolation: { escapeValue: false },
          })}
        </Typography>
      ) : null}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Typography variant="body2">
          {phone
            ? t(
                'orders.payNowDeferred.sendTo',
                'Mobile Money request to {{phone}}',
                {
                  phone: maskPhoneE164(phone),
                  interpolation: { escapeValue: false },
                }
              )
            : t(
                'orders.payNowDeferred.phoneRequired',
                'Add a Mobile Money number to receive the payment request.'
              )}
        </Typography>
        <Button size="small" disabled={busy} onClick={() => void openChooser()}>
          {phone
            ? t('orders.payNowDeferred.change', 'Change')
            : t('orders.payNowDeferred.add', 'Add')}
        </Button>
      </Box>
      {error ? <Alert severity="error">{error}</Alert> : null}
      <Button
        variant="contained"
        fullWidth
        disabled={busy}
        startIcon={
          busy ? <CircularProgress size={18} color="inherit" /> : undefined
        }
        onClick={() => void pay()}
      >
        {t('orders.payNowDeferred.cta', 'Pay now')}
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>
          {t('orders.payNowDeferred.chooseTitle', 'Mobile Money number')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>
            {t(
              'orders.payNowDeferred.chooseBodySimple',
              'Choose the number that will receive the payment request.'
            )}
          </Typography>
          {loadingPhones ? <CircularProgress size={22} /> : null}
          <Stack spacing={1}>
            {choices.map((choice) => (
              <Button
                key={choice}
                variant="outlined"
                onClick={() => choose(choice)}
                sx={{ justifyContent: 'flex-start' }}
                startIcon={
                  <Radio
                    checked={choice === phone}
                    size="small"
                    tabIndex={-1}
                    sx={{ p: 0 }}
                  />
                }
              >
                {choice}
              </Button>
            ))}
          </Stack>
          <Box sx={{ mt: 2.5 }}>
            <CountryPhoneNumberInput
              countryCode={country}
              onCountryCodeChange={setCountry}
              nationalNumber={national}
              onNationalNumberChange={setNational}
              countryLabel={t('orders.payNowDeferred.country', 'Country')}
              phoneLabel={t(
                'orders.payNowDeferred.newPhone',
                'New Mobile Money number'
              )}
              invalidPhoneMessage={t(
                'orders.payNowDeferred.invalidPhone',
                'This phone number cannot receive a Mobile Money request for this order.'
              )}
              isPhoneValid={!national || newValid}
            />
            <Button
              fullWidth
              variant="contained"
              sx={{ mt: 1.5 }}
              disabled={!newValid}
              onClick={() => parsed && choose(parsed.number)}
            >
              {t('orders.payNowDeferred.usePhone', 'Use this number')}
            </Button>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>
            {t('common.cancel', 'Cancel')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
