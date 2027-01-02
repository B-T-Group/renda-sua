import {
  AccountBalanceWalletOutlined,
  CheckCircle,
  Close,
  PaymentsOutlined,
  PhoneIphone,
  Refresh,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import React, { useEffect, useState } from 'react';
import { BottomSheet } from '../common/BottomSheet';
import PhoneInput from '../common/PhoneInput';
import {
  type CompleteDeliveryOrderLike,
  type CompleteDeliveryStep,
  completeDeliveryAmount,
  completeDeliveryClientName,
  completeDeliveryCopy,
  completeDeliveryPaidBy,
  maskDoorstepPhone,
} from '../../utils/completeDelivery';

const GREEN = '#0B7A3B';
const NAVY = '#0B2E6F';

export interface CompleteDeliverySheetProps {
  open: boolean;
  order: CompleteDeliveryOrderLike | null;
  language?: string | null;
  step: CompleteDeliveryStep;
  mobileMoneyAvailable: boolean;
  requestPhoneMasked?: string | null;
  busy?: boolean;
  error?: string | null;
  notice?: string | null;
  cashConfirmedHere?: boolean;
  onStepChange: (step: CompleteDeliveryStep) => void;
  onClose: () => void;
  onConfirmCash: () => void | Promise<void>;
  onSendRequest: (phoneOverride?: string) => Promise<boolean>;
  onBackToOrders: () => void;
}

export const CompleteDeliverySheet: React.FC<CompleteDeliverySheetProps> = ({
  open,
  order,
  language,
  step,
  mobileMoneyAvailable,
  requestPhoneMasked,
  busy = false,
  error,
  notice,
  cashConfirmedHere = false,
  onStepChange,
  onClose,
  onConfirmCash,
  onSendRequest,
  onBackToOrders,
}) => {
  const copy = completeDeliveryCopy(language);
  const [phone, setPhone] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (step !== 'otherPhone') setPhone(undefined);
  }, [step]);
  if (!order) return null;

  const amount = completeDeliveryAmount(order, language);
  const clientName = completeDeliveryClientName(order);
  const clientPhoneMasked = maskDoorstepPhone(order.client?.user?.phone_number);
  const pendingBy = order.cash_delivery_pending_mobile_payment?.initiated_by;
  const sentTo = requestPhoneMasked ?? clientPhoneMasked;
  const close = () => {
    if (!busy) onClose();
  };

  const header = (title: string) => (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 }}>
      <Typography component="h2" sx={{ fontSize: 21, fontWeight: 700, color: '#0F172A' }}>
        {title}
      </Typography>
      <IconButton aria-label={copy.close} onClick={close} size="small" sx={{ bgcolor: '#F1F0EC' }} data-testid="complete-delivery-close">
        <Close fontSize="small" />
      </IconButton>
    </Box>
  );

  const amountBox = (
    <Box sx={{ bgcolor: '#FAF9F7', borderRadius: 3, py: 1.75, textAlign: 'center', mb: 1.75 }}>
      <Typography sx={{ fontSize: 13, color: '#64748B' }}>{copy.amountToCollect}</Typography>
      <Typography sx={{ fontSize: 28, fontWeight: 800, color: NAVY }} data-testid="complete-delivery-amount">
        {amount}
      </Typography>
    </Box>
  );

  const detailRow = (label: string, value: string) => (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1.5, py: 1 }}>
      <Typography sx={{ fontSize: 14, color: '#64748B' }}>{label}</Typography>
      <Typography sx={{ fontSize: 15, fontWeight: 700, color: NAVY, textAlign: 'right' }}>{value}</Typography>
    </Box>
  );

  const choice = (
    testId: string,
    tone: 'cash' | 'request',
    icon: React.ReactNode,
    title: string,
    hint: string,
    onClick: () => void,
    loading = false
  ) => (
    <Box
      component="button"
      type="button"
      data-testid={testId}
      disabled={busy}
      onClick={onClick}
      sx={{
        display: 'block',
        width: '100%',
        textAlign: 'left',
        cursor: 'pointer',
        font: 'inherit',
        border: '1.5px solid',
        borderColor: tone === 'cash' ? '#86C9A3' : '#BFD0F5',
        bgcolor: tone === 'cash' ? '#F1FAF4' : '#F3F6FD',
        borderRadius: 3,
        p: 1.75,
        mb: 1.5,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
        <Box
          sx={{
            width: 34,
            height: 34,
            borderRadius: 2,
            bgcolor: tone === 'cash' ? GREEN : '#1D4ED8',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {loading ? <CircularProgress size={18} sx={{ color: '#fff' }} /> : icon}
        </Box>
        <Typography sx={{ fontSize: 16, fontWeight: 700, color: '#0F172A' }}>{title}</Typography>
      </Box>
      <Typography sx={{ fontSize: 13, color: '#64748B', mt: 0.75, ml: 5.5 }}>{hint}</Typography>
    </Box>
  );

  const primarySx = { minHeight: 50, borderRadius: 2, bgcolor: GREEN, fontWeight: 700, textTransform: 'none', fontSize: 16, '&:hover': { bgcolor: '#096530' } } as const;
  const secondarySx = { minHeight: 50, borderRadius: 2, textTransform: 'none', fontWeight: 600, fontSize: 15, color: NAVY } as const;

  let body: React.ReactNode = null;
  if (step === 'choose') {
    body = (
      <>
        {header(copy.title)}
        <Typography sx={{ fontSize: 14, color: '#64748B', mb: 1.5 }}>{copy.howPaying}</Typography>
        {amountBox}
        {choice('complete-delivery-cash-choice', 'cash', <PaymentsOutlined fontSize="small" />, copy.cashTitle, copy.cashHint, () => onStepChange('confirmCash'))}
        {mobileMoneyAvailable ? (
          <>
            {choice(
              'complete-delivery-request-choice',
              'request',
              <PhoneIphone fontSize="small" />,
              copy.requestTitle,
              clientPhoneMasked ? copy.requestTo(clientPhoneMasked) : copy.requestHint,
              () => void onSendRequest(undefined),
              busy
            )}
            <Button fullWidth data-testid="complete-delivery-other-phone" disabled={busy} onClick={() => onStepChange('otherPhone')} sx={{ textTransform: 'none', fontWeight: 600 }}>
              {copy.otherPhone}
            </Button>
          </>
        ) : null}
        {error ? <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert> : null}
        <Button fullWidth data-testid="complete-delivery-not-now" onClick={close} sx={{ textTransform: 'none', fontWeight: 600, color: '#64748B' }}>
          {copy.notNow}
        </Button>
      </>
    );
  } else if (step === 'confirmCash') {
    const cameFromWaiting = Boolean(order.cash_delivery_pending_mobile_payment);
    body = (
      <>
        {header(copy.confirmCashTitle(amount))}
        <Box sx={{ display: 'flex', justifyContent: 'center', my: 1.5 }}>
          <Box sx={{ width: 64, height: 64, borderRadius: '50%', bgcolor: '#E6F4EC', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <AccountBalanceWalletOutlined sx={{ color: GREEN, fontSize: 32 }} />
          </Box>
        </Box>
        <Typography sx={{ textAlign: 'center', color: '#64748B', mb: 1.5 }}>{copy.confirmCashHint}</Typography>
        {error ? <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert> : null}
        <Stack direction="row" spacing={1.25}>
          <Button variant="outlined" data-testid="complete-delivery-cash-back" disabled={busy} onClick={() => onStepChange(cameFromWaiting ? 'waiting' : 'choose')} sx={{ ...secondarySx, flex: 1 }}>
            {copy.back}
          </Button>
          <Button variant="contained" data-testid="complete-delivery-cash-confirm" disabled={busy} onClick={() => void onConfirmCash()} sx={{ ...primarySx, flex: 1.4 }}>
            {busy ? <CircularProgress size={20} sx={{ color: '#fff' }} /> : copy.confirm}
          </Button>
        </Stack>
      </>
    );
  } else if (step === 'otherPhone') {
    const valid = Boolean(phone && phone.replace(/\D/g, '').length >= 8);
    body = (
      <>
        {header(copy.otherPhoneTitle)}
        <Typography sx={{ fontSize: 14, color: '#64748B', mb: 1.5 }}>{copy.otherPhoneHint}</Typography>
        {amountBox}
        <PhoneInput value={phone} onChange={setPhone} disabled={busy} fullWidth />
        {error ? <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert> : null}
        <Stack direction="row" spacing={1.25} sx={{ mt: 1.75 }}>
          <Button variant="outlined" data-testid="complete-delivery-phone-back" disabled={busy} onClick={() => onStepChange('choose')} sx={{ ...secondarySx, flex: 1 }}>
            {copy.back}
          </Button>
          <Button
            variant="contained"
            data-testid="complete-delivery-phone-send"
            disabled={busy || !valid}
            onClick={() => {
              if (phone) void onSendRequest(phone);
            }}
            sx={{ ...primarySx, flex: 1.4 }}
          >
            {busy ? <CircularProgress size={20} sx={{ color: '#fff' }} /> : copy.sendRequest}
          </Button>
        </Stack>
      </>
    );
  } else if (step === 'waiting') {
    body = (
      <>
        {header(copy.waitingTitle)}
        <Box sx={{ display: 'flex', justifyContent: 'center', my: 1.5 }}>
          <Box sx={{ width: 64, height: 64, borderRadius: '50%', bgcolor: '#E8EEFB', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <PhoneIphone sx={{ color: '#1D4ED8', fontSize: 30 }} />
          </Box>
        </Box>
        <Typography sx={{ textAlign: 'center', fontSize: 18, fontWeight: 700 }}>{copy.checkPhone}</Typography>
        <Typography sx={{ textAlign: 'center', color: '#64748B', mb: 1.5 }}>
          {pendingBy !== 'client' && clientName ? copy.waitingForNamed(clientName) : copy.waitingFor}
        </Typography>
        <Box sx={{ bgcolor: '#FAF9F7', borderRadius: 3, px: 1.75, py: 0.75, mb: 1.5 }}>
          {detailRow(copy.amountToCollect, amount)}
          {sentTo ? detailRow(copy.requestSentTo, sentTo) : null}
        </Box>
        <Alert severity="info" sx={{ mb: 1.5 }}>{copy.autoComplete}</Alert>
        {notice ? <Typography role="status" sx={{ textAlign: 'center', color: GREEN, fontWeight: 600, mb: 1 }}>{notice}</Typography> : null}
        {error ? <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert> : null}
        <Stack direction="row" spacing={1.25}>
          <Button variant="outlined" startIcon={busy ? <CircularProgress size={16} /> : <Refresh />} data-testid="complete-delivery-resend" disabled={busy} onClick={() => void onSendRequest(undefined)} sx={{ ...secondarySx, flex: 1 }}>
            {copy.resend}
          </Button>
          <Button variant="outlined" startIcon={<PaymentsOutlined />} data-testid="complete-delivery-switch-cash" disabled={busy} onClick={() => onStepChange('confirmCash')} sx={{ ...secondarySx, flex: 1, color: GREEN, borderColor: '#86C9A3' }}>
            {copy.switchToCash}
          </Button>
        </Stack>
      </>
    );
  } else {
    const paidBy = completeDeliveryPaidBy(order, cashConfirmedHere);
    const at = order.actual_delivery_time || order.updated_at;
    const atLabel = at
      ? new Date(at).toLocaleTimeString(copy.fr ? 'fr-FR' : 'en-US', { hour: '2-digit', minute: '2-digit' })
      : null;
    body = (
      <>
        {header('')}
        <Box sx={{ display: 'flex', justifyContent: 'center', my: 1.5 }}>
          <Box sx={{ width: 64, height: 64, borderRadius: '50%', bgcolor: GREEN, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CheckCircle sx={{ color: '#fff', fontSize: 36 }} />
          </Box>
        </Box>
        <Typography role="status" data-testid="complete-delivery-done" sx={{ textAlign: 'center', fontSize: 22, fontWeight: 700 }}>
          {copy.completedTitle}
        </Typography>
        <Typography sx={{ textAlign: 'center', color: '#64748B', mb: 1.5 }}>
          {paidBy === 'cash' ? copy.completedCash : copy.completedMobile}
        </Typography>
        <Box sx={{ bgcolor: '#FAF9F7', borderRadius: 3, px: 1.75, py: 0.75, mb: 1.5 }}>
          {detailRow(copy.amountReceived, amount)}
          {detailRow(copy.paymentMethod, paidBy === 'cash' ? copy.cash : copy.mobileMoney)}
          {order.order_number ? detailRow(copy.order, '#' + order.order_number) : null}
          {atLabel ? detailRow(copy.completedAt, atLabel) : null}
        </Box>
        <Button fullWidth variant="contained" data-testid="complete-delivery-back-to-orders" onClick={onBackToOrders} sx={{ ...primarySx, bgcolor: '#0A4FB5', '&:hover': { bgcolor: '#083A86' }, mt: 0.5 }}>
          {copy.backToOrders}
        </Button>
        <Button fullWidth data-testid="complete-delivery-view-order" onClick={onClose} sx={{ textTransform: 'none', fontWeight: 600, mt: 0.5 }}>
          {copy.viewOrder}
        </Button>
      </>
    );
  }

  return (
    <BottomSheet open={open} onClose={close}>
      <Box data-testid={'complete-delivery-sheet-' + step} sx={{ maxWidth: 520, mx: 'auto' }}>
        <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: '#D6D3CD', mx: 'auto', mb: 1 }} />
        {body}
      </Box>
    </BottomSheet>
  );
};

export default CompleteDeliverySheet;
