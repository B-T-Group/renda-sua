import { CheckCircleOutline, PaymentsOutlined } from '@mui/icons-material';
import { Alert, Box, Button, Card, Stack, Typography } from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../hooks/useApiClient';
import {
  type CashAtDeliveryOrderLike,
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
  // Server accepted the agent confirmation; covers a refresh that has not landed yet.
  const [confirmedLocally, setConfirmedLocally] = useState(false);

  if (!isCashAtDeliveryOrder(order)) return null;

  const currency = order.currency || 'XAF';
  const status = order.current_status || '';
  const merchantCash = resolveMerchantCashAmount(order);
  const clientCash = resolveClientCashToCollect(order);

  const runAction = async (url: string, onSuccess?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.post(url, {});
      onSuccess?.();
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
  if (status === 'assigned_to_agent') {
    const formattedX = formatCashAmount(merchantCash, currency, isFr);
    const paid = Boolean(order.merchant_cash_paid_at) || confirmedLocally;
    return (
      <Card
        variant="outlined"
        sx={{ p: 2, mb: 2, borderColor: 'warning.main', bgcolor: 'rgba(245,158,11,0.06)' }}
        data-testid="web-agent-cash-pickup-card"
      >
        <Stack spacing={1.25}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <PaymentsOutlined color="warning" />
            <Typography variant="subtitle1" fontWeight={700} color="warning.dark">
              {isFr
                ? `Payez ${formattedX} en espèces au commerçant`
                : `Pay the merchant ${formattedX} in cash`}
            </Typography>
          </Box>
          <Typography variant="body2" color="text.secondary">
            {isFr
              ? 'Remettez exactement ce montant en espèces au commerçant au retrait, puis confirmez ci-dessous.'
              : 'Hand this exact cash amount to the merchant at pickup, then confirm below.'}
          </Typography>
          {paid ? (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: 'success.dark' }}>
              <CheckCircleOutline fontSize="small" />
              <Typography variant="body2" fontWeight={600}>
                {isFr ? 'Paiement en espèces au commerçant confirmé' : 'Merchant cash payment confirmed'}
              </Typography>
            </Box>
          ) : (
            <Button
              variant="contained"
              color="warning"
              disabled={busy}
              onClick={() =>
                runAction(`/orders/${order.id}/cash-delivery/agent-confirm-merchant-paid`, () =>
                  setConfirmedLocally(true)
                )
              }
              sx={{ alignSelf: 'flex-start' }}
            >
              {isFr ? 'Confirmer le paiement en espèces' : 'Confirm cash paid'}
            </Button>
          )}
          {error ? <Alert severity="error">{error}</Alert> : null}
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
              ? 'Encaissez ce montant total auprès du client, puis confirmez pour terminer la livraison.'
              : 'Collect this full total in cash from the client, then confirm to complete the delivery.'}
          </Typography>
          <Button
            variant="contained"
            color="success"
            disabled={busy}
            onClick={() => runAction(`/orders/${order.id}/cash-delivery/collect-and-complete`)}
            sx={{ alignSelf: 'flex-start' }}
          >
            {isFr
              ? 'Confirmer l’encaissement et terminer la livraison'
              : 'Confirm cash collected & complete delivery'}
          </Button>
          {error ? <Alert severity="error">{error}</Alert> : null}
        </Stack>
      </Card>
    );
  }

  return null;
};
