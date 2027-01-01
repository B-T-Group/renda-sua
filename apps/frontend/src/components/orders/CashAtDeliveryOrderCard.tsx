import { CheckCircleOutline, PaymentsOutlined } from '@mui/icons-material';
import { Alert, Box, Button, Card, Stack, Typography } from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../hooks/useApiClient';
import { doorstepPendingAgentCopy } from '../../utils/doorstepPayment';
import {
  type CashAtDeliveryOrderLike,
  cashPickupCopy,
  formatCashAmount,
  isCashAtDeliveryOrder,
  resolveMerchantCashAmount,
  resolveClientCashToCollect,
} from '../../utils/cashAtDelivery';

export interface CashAtDeliveryOrderCardProps {
  order: CashAtDeliveryOrderLike & { id: string; current_status?: string | null };
  role: 'agent' | 'business';
  onUpdated?: () => void | Promise<void>;
}

export const CashAtDeliveryOrderCard: React.FC<CashAtDeliveryOrderCardProps> = ({
  order,
  role,
  onUpdated,
}) => {
  const { i18n } = useTranslation();
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');
  const apiClient = useApiClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingMobile =
    role === 'agent' && Boolean((order as any).cash_delivery_pending_mobile_payment);
  const refresh = React.useRef(onUpdated);
  React.useEffect(() => {
    refresh.current = onUpdated;
  });
  // A declined or expired request does not change the order, so refresh while waiting.
  React.useEffect(() => {
    if (!pendingMobile) return;
    const id = setInterval(() => {
      void refresh.current?.();
    }, 10000);
    return () => clearInterval(id);
  }, [pendingMobile]);

  if (!isCashAtDeliveryOrder(order)) return null;

  const currency = order.currency || 'XAF';
  const status = order.current_status || '';
  const merchantCash = resolveMerchantCashAmount(order);
  const clientCash = resolveClientCashToCollect(order);

  const runAction = async (url: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.post(url, {});
      await onUpdated?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          (isFr ? 'Une erreur est survenue.' : 'Something went wrong.')
      );
    } finally {
      setBusy(false);
    }
  };

  if (role === 'business') {
    const formattedX = formatCashAmount(merchantCash, currency, isFr);
    const received = Boolean(order.merchant_cash_received_at);
    const canConfirm =
      !received &&
      ['assigned_to_agent', 'picked_up', 'out_for_delivery', 'complete'].includes(status);

    return (
      <Card
        variant="outlined"
        sx={{ p: 2, mb: 2, borderColor: 'success.main', bgcolor: 'rgba(4,120,87,0.04)' }}
        data-testid="web-merchant-cash-delivery-card"
      >
        <Stack spacing={1.25}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <PaymentsOutlined color="success" />
            <Typography variant="subtitle1" fontWeight={700} color="success.dark">
              {isFr
                ? `Vous recevrez ${formattedX} en espèces du livreur`
                : `You’ll receive ${formattedX} in cash from the agent`}
            </Typography>
          </Box>
          <Typography variant="body2" color="text.secondary">
            {isFr
              ? 'Le livreur interne Rendasua vous règle vos gains en espèces lors du retrait.'
              : 'The internal Rendasua delivery agent pays your earnings in cash at pickup.'}
          </Typography>
          {received ? (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: 'success.dark' }}>
              <CheckCircleOutline fontSize="small" />
              <Typography variant="body2" fontWeight={600}>
                {isFr ? 'Réception en espèces confirmée' : 'Cash receipt confirmed'}
              </Typography>
            </Box>
          ) : canConfirm ? (
            <Button
              variant="contained"
              color="success"
              disabled={busy}
              onClick={() => runAction(`/orders/${order.id}/cash-delivery/merchant-confirm-cash-received`)}
              sx={{ alignSelf: 'flex-start' }}
            >
              {isFr ? 'Confirmer la réception en espèces' : 'Confirm cash received'}
            </Button>
          ) : null}
          {error ? <Alert severity="error">{error}</Alert> : null}
        </Stack>
      </Card>
    );
  }

  // Agent role
  const pendingCopy = doorstepPendingAgentCopy(order as any, i18n.language);
  if (pendingCopy) {
    return (
      <Alert
        severity="info"
        sx={{ mb: 2 }}
        data-testid="web-agent-cash-delivery-mobile-pending"
      >
        <Typography variant="subtitle2" fontWeight={700}>
          {isFr ? 'Paiement Mobile Money en attente' : 'Mobile Money payment pending'}
        </Typography>
        {pendingCopy}
      </Alert>
    );
  }

  if (status === 'assigned_to_agent') {
    const pickupCopy = cashPickupCopy(order, i18n.language);
    const paid = Boolean(order.merchant_cash_paid_at);
    return (
      <Card
        variant="outlined"
        sx={{ p: 2, mb: 2, borderColor: 'warning.main', bgcolor: 'rgba(245,158,11,0.06)' }}
        data-testid="web-agent-cash-pickup-card"
      >
        <Stack spacing={1.25}>
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
            <PaymentsOutlined color="warning" />
            <Typography variant="subtitle1" fontWeight={700} color="warning.dark">
              {pickupCopy.title}
            </Typography>
          </Box>
          {paid ? (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: 'success.dark' }}>
              <CheckCircleOutline fontSize="small" />
              <Typography variant="body2" fontWeight={600}>
                {isFr ? 'Paiement en espèces au commerçant confirmé' : 'Merchant cash payment confirmed'}
              </Typography>
            </Box>
          ) : null}
          <Typography variant="body2" color="text.secondary">
            {pickupCopy.description}
          </Typography>
        </Stack>
      </Card>
    );
  }

  if (status === 'out_for_delivery' || status === 'awaiting_client_confirmation') {
    const formattedY = formatCashAmount(clientCash, currency, isFr);
    return (
      <Card
        variant="outlined"
        sx={{ p: 2, mb: 2, borderColor: 'success.main', bgcolor: 'rgba(4,120,87,0.06)' }}
        data-testid="web-agent-cash-delivery-card"
      >
        <Stack spacing={1.25}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <PaymentsOutlined color="success" />
            <Typography variant="subtitle1" fontWeight={700} color="success.dark">
              {isFr
                ? `Encaissez ${formattedY} en espèces`
                : `Collect ${formattedY} in cash`}
            </Typography>
          </Box>
          <Typography variant="body2" color="text.secondary">
            {isFr
              ? ((order as any).cash_delivery_mobile_money_available === true
                  ? 'Encaissez ce montant en espèces ou envoyez une demande Mobile Money au client.'
                  : 'Encaissez ce montant total auprès du client, puis confirmez pour terminer la livraison.')
              : ((order as any).cash_delivery_mobile_money_available === true
                  ? 'Collect this amount in cash or send the client a Mobile Money request.'
                  : 'Collect this full total in cash from the client, then confirm to complete the delivery.')}
          </Typography>
        </Stack>
      </Card>
    );
  }

  return null;
};
