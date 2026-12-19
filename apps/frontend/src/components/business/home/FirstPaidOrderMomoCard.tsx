import CelebrationOutlinedIcon from '@mui/icons-material/CelebrationOutlined';
import PhoneAndroidOutlinedIcon from '@mui/icons-material/PhoneAndroidOutlined';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  Stack,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import type { BusinessVerificationStatus } from '../../../hooks/useBusinessVerification';
import { useMobilePaymentPhones } from '../../../hooks/useMobilePaymentPhones';
import { isFirstPaidOrderMomoPromptVisible } from '../../../utils/businessDashboardSetup';
import PhoneInput from '../../common/PhoneInput';

export interface FirstPaidOrderMomoCardProps {
  status: BusinessVerificationStatus | null | undefined;
  onConfirmed?: () => void | Promise<void>;
  /** For tests / captures: open directly to celebration or confirm sheet. */
  initialModalStep?: 'closed' | 'celebration' | 'confirm';
}

const SEEN_KEY_PREFIX = 'rendasua_first_paid_order_celebrated_';

function formatCurrencyAmount(amount: number, currency: string): string {
  const rounded = currency === 'XAF' || currency === 'XOF' ? Math.round(amount) : amount;
  const formatted = new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: currency === 'XAF' || currency === 'XOF' ? 0 : 2,
  }).format(rounded);
  const label = currency === 'XAF' || currency === 'XOF' ? 'FCFA' : currency;
  return `${formatted} ${label}`;
}

function parsePhoneParts(e164: string): { countryCode: string; phoneNumber: string } | null {
  const parsed = parsePhoneNumberFromString(e164);
  if (!parsed || !parsed.isValid()) return null;
  return {
    countryCode: String(parsed.countryCallingCode),
    phoneNumber: String(parsed.nationalNumber),
  };
}

export const FirstPaidOrderMomoCard: React.FC<FirstPaidOrderMomoCardProps> = ({
  status,
  onConfirmed,
  initialModalStep,
}) => {
  const { t } = useTranslation();
  const visible = isFirstPaidOrderMomoPromptVisible(status);
  const order = status?.firstPaidOrder ?? null;
  const { createPhone, confirmVerification } = useMobilePaymentPhones(false);

  const [step, setStep] = useState<'closed' | 'celebration' | 'confirm'>(
    initialModalStep ?? 'closed'
  );
  const [phoneValue, setPhoneValue] = useState<string>(order?.locationPhone ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPhoneValue(order?.locationPhone ?? '');
  }, [order?.locationPhone]);

  useEffect(() => {
    if (!visible || !order || initialModalStep !== undefined) return;
    try {
      const key = `${SEEN_KEY_PREFIX}${order.id}`;
      if (!window.localStorage.getItem(key)) {
        window.localStorage.setItem(key, '1');
        setStep('celebration');
      }
    } catch {
      setStep('celebration');
    }
  }, [visible, order, initialModalStep]);

  const formattedEarnings = useMemo(() => {
    if (!order) return '';
    return formatCurrencyAmount(order.amount, order.currency);
  }, [order]);

  if (!visible || !order) return null;

  const handleConfirm = async () => {
    setError(null);
    const trimmed = (phoneValue ?? '').trim();
    const parts = parsePhoneParts(trimmed);
    if (!parts) {
      setError(
        t(
          'business.firstOrderMomo.invalidPhone',
          'Enter a valid Mobile Money phone number.'
        )
      );
      return;
    }
    setSubmitting(true);
    try {
      const sameAsLocationPhone =
        Boolean(order.mobilePaymentPhoneId) &&
        Boolean(order.locationPhone) &&
        trimmed.replace(/\s+/g, '') === order.locationPhone!.replace(/\s+/g, '');

      let phoneId = sameAsLocationPhone ? order.mobilePaymentPhoneId! : '';
      if (!phoneId) {
        const created = await createPhone(parts.countryCode, parts.phoneNumber, true);
        phoneId = created.id;
      }
      await confirmVerification(phoneId, order.businessLocationId);
      setStep('closed');
      await onConfirmed?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          t(
            'business.firstOrderMomo.confirmFailed',
            'Could not confirm your Mobile Money number. Please try again.'
          )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* Persistent dashboard reminder card until MoMo payout phone is confirmed */}
      <Card
        variant="outlined"
        data-testid="first-paid-order-momo-card"
        sx={{
          mb: 2.5,
          borderColor: 'success.main',
          borderWidth: 1.5,
          borderRadius: 2.5,
          bgcolor: '#F2FBF5',
        }}
      >
        <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            alignItems={{ xs: 'stretch', sm: 'center' }}
            justifyContent="space-between"
          >
            <Stack direction="row" spacing={1.5} alignItems="flex-start">
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  bgcolor: 'success.main',
                  color: 'common.white',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <CelebrationOutlinedIcon fontSize="small" />
              </Box>
              <Box>
                <Typography variant="subtitle1" fontWeight={700} color="success.dark">
                  {t('business.firstOrderMomo.title', 'Your first order is paid!')}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                  {t(
                    'business.firstOrderMomo.bannerBody',
                    'You earned {{amount}} on Order #{{orderNumber}}. Confirm your Mobile Money number so we can send this payment and your future payouts.',
                    { amount: formattedEarnings, orderNumber: order.orderNumber }
                  )}
                </Typography>
              </Box>
            </Stack>
            <Button
              variant="contained"
              color="success"
              onClick={() => {
                setError(null);
                setStep('confirm');
              }}
              data-testid="first-paid-order-momo-cta"
              sx={{ textTransform: 'none', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              {t('business.firstOrderMomo.cta', 'Confirm Mobile Money number')}
            </Button>
          </Stack>
        </CardContent>
      </Card>

      {/* Celebration Modal (shown once on first paid order) */}
      <Dialog
        open={step === 'celebration'}
        onClose={() => setStep('closed')}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
        data-testid="first-paid-order-celebration-dialog"
      >
        <DialogContent sx={{ textAlign: 'center', py: 3.5, px: 3 }}>
          <Box
            sx={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              bgcolor: '#FFF4E0',
              color: '#D97706',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              mb: 1.5,
            }}
          >
            <CelebrationOutlinedIcon fontSize="large" />
          </Box>
          <Typography variant="h6" fontWeight={800} sx={{ mb: 1.5 }}>
            {t('business.firstOrderMomo.title', 'Your first order is paid!')}
          </Typography>
          <Box
            sx={{
              bgcolor: '#E7F6EC',
              borderRadius: 2,
              py: 1.5,
              px: 2,
              mb: 1.5,
            }}
          >
            <Typography variant="caption" color="success.dark" fontWeight={600}>
              {t('business.firstOrderMomo.youEarned', 'You earned')}
            </Typography>
            <Typography variant="h5" fontWeight={800} color="success.dark">
              {formattedEarnings}
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
            {t(
              'business.firstOrderMomo.orderMeta',
              'Order #{{orderNumber}} · paid with Mobile Money',
              { orderNumber: order.orderNumber }
            )}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
            {t(
              'business.firstOrderMomo.subtitle',
              'Tell us where to send this payment and your future payouts.'
            )}
          </Typography>
          <Stack spacing={1}>
            <Button
              variant="contained"
              color="success"
              fullWidth
              size="large"
              onClick={() => {
                setError(null);
                setStep('confirm');
              }}
              data-testid="celebration-confirm-momo-btn"
              sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
            >
              {t('business.firstOrderMomo.cta', 'Confirm Mobile Money number')}
            </Button>
            <Button
              variant="text"
              fullWidth
              onClick={() => setStep('closed')}
              data-testid="celebration-later-btn"
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              {t('business.firstOrderMomo.later', 'Later')}
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>

      {/* Confirm Mobile Money Number Sheet / Dialog */}
      <Dialog
        open={step === 'confirm'}
        onClose={() => !submitting && setStep('closed')}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
        data-testid="first-paid-order-confirm-dialog"
      >
        <DialogContent sx={{ py: 3, px: 3 }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
            <PhoneAndroidOutlinedIcon color="primary" fontSize="small" />
            <Typography variant="h6" fontWeight={800}>
              {t('business.firstOrderMomo.confirmTitle', 'Confirm your Mobile Money number')}
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t(
              'business.firstOrderMomo.confirmSubtitle',
              'This is where this payment and all future payouts will be sent.'
            )}
          </Typography>

          <Box sx={{ mb: 2 }}>
            <PhoneInput
              value={phoneValue}
              onChange={(val) => {
                setPhoneValue(val ?? '');
                setError(null);
              }}
              label={t('business.firstOrderMomo.phoneLabel', 'Mobile Money phone number')}
              defaultCountry="CM"
              fullWidth
              disabled={submitting}
            />
          </Box>

          <Typography variant="body2" fontWeight={700} sx={{ mb: 1.5 }}>
            {t(
              'business.firstOrderMomo.question',
              'Can this number receive Mobile Money payments?'
            )}
          </Typography>

          {error ? (
            <Alert severity="error" sx={{ mb: 1.5 }}>
              {error}
            </Alert>
          ) : null}

          <Stack spacing={1}>
            <Button
              variant="contained"
              color="success"
              fullWidth
              size="large"
              disabled={submitting}
              onClick={() => void handleConfirm()}
              data-testid="confirm-momo-yes-btn"
              sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
            >
              {t('business.firstOrderMomo.yesReceives', 'Yes, it receives Mobile Money')}
            </Button>
            <Button
              variant="text"
              fullWidth
              disabled={submitting}
              onClick={() => {
                setPhoneValue('');
                setError(null);
              }}
              data-testid="confirm-momo-another-btn"
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              {t('business.firstOrderMomo.useAnother', 'No, use another number')}
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  );
};
