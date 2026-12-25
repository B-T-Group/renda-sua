import {
  CheckCircleOutline,
  GavelOutlined,
  PaymentsOutlined,
  PlaceOutlined,
  ScheduleOutlined,
  TableRestaurantOutlined,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../../hooks/useApiClient';
import type { OrderData } from '../../../hooks/useOrderById';
import {
  isCashAtPickupOrder,
  isWithinStrikeDisputeWindow,
} from '../../../utils/cashAtPickup';
import { MoneyDisplay } from '../shared';

export interface CashAtPickupClientCardProps {
  order: OrderData;
  onActionComplete?: () => void;
  onShowNotification?: (
    message: string,
    severity: 'success' | 'error' | 'warning' | 'info'
  ) => void;
}

function formatDeadline(iso: string | null | undefined, locale: string): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString(locale.startsWith('fr') ? 'fr-FR' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export const CashAtPickupClientCard: React.FC<CashAtPickupClientCardProps> = ({
  order,
  onActionComplete,
  onShowNotification,
}) => {
  const { t, i18n } = useTranslation();
  const apiClient = useApiClient();
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [disputed, setDisputed] = useState(false);

  if (!isCashAtPickupOrder(order)) return null;

  const isPaid = Boolean(order.cash_collected_at) || order.current_status === 'complete';
  const isFailed = order.current_status === 'failed';
  const canDispute =
    isFailed && !disputed && isWithinStrikeDisputeWindow(order.updated_at);
  const amountToBring = Number(order.total_amount ?? order.subtotal ?? 0);
  const deadlineLabel = formatDeadline(
    order.preferred_delivery_time || order.estimated_delivery_time,
    i18n.language || 'en'
  );
  const addr = order.business_location?.address;
  const storeAddress = [addr?.address_line_1, addr?.city]
    .filter(Boolean)
    .join(', ');

  const handleSubmitDispute = async () => {
    const trimmed = notes.trim();
    if (!trimmed || !apiClient) return;
    setSubmitting(true);
    try {
      await apiClient.post('/orders/' + order.id + '/cash-pickup-strike/dispute', {
        notes: trimmed,
      });
      setDisputed(true);
      setDisputeOpen(false);
      setNotes('');
      onShowNotification?.(
        t(
          'orders.cashAtPickup.dispute.submitted',
          'Your no-show strike dispute has been submitted for review.'
        ),
        'success'
      );
      onActionComplete?.();
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        t(
          'orders.cashAtPickup.dispute.error',
          'Could not submit your dispute. Please try again.'
        );
      onShowNotification?.(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Card
        variant="outlined"
        sx={{
          mb: 2,
          borderColor: isPaid ? 'success.main' : 'primary.light',
          bgcolor: isPaid ? 'rgba(46,125,50,0.04)' : 'rgba(10,79,181,0.03)',
        }}
        data-testid="cash-at-pickup-client-card"
      >
        <CardContent>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
            sx={{ mb: 1.5 }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              {isPaid ? (
                <CheckCircleOutline color="success" />
              ) : (
                <PaymentsOutlined color="primary" />
              )}
              <Typography variant="subtitle1" fontWeight={700}>
                {isPaid
                  ? t('orders.cashAtPickup.client.paidTitle', 'Cash paid at pickup')
                  : t(
                      'orders.cashAtPickup.client.title',
                      'Cash at Pickup — Free ($0 fee)'
                    )}
              </Typography>
            </Stack>
            <Chip
              size="small"
              color="success"
              label={t('checkout.cashAtPickup.freeBadge', 'Free ($0 fee)')}
            />
          </Stack>

          <Stack spacing={1}>
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                p: 1.5,
                borderRadius: 1.5,
                bgcolor: 'background.paper',
                border: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Typography variant="body2" color="text.secondary">
                {isPaid
                  ? t('orders.cashAtPickup.client.amountPaid', 'Cash paid')
                  : t(
                      'orders.cashAtPickup.client.amountToBring',
                      'Exact cash to bring'
                    )}
              </Typography>
              <MoneyDisplay
                amount={amountToBring}
                currency={order.currency}
                variant="h6"
                color={isPaid ? 'success' : 'primary'}
              />
            </Box>

            {order.business_location?.name || storeAddress ? (
              <Stack direction="row" spacing={1} alignItems="center">
                <PlaceOutlined fontSize="small" color="action" />
                <Typography variant="body2">
                  {[order.business_location?.name, storeAddress]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography>
              </Stack>
            ) : null}

            {order.eat_in && order.table_label ? (
              <Stack direction="row" spacing={1} alignItems="center">
                <TableRestaurantOutlined fontSize="small" color="action" />
                <Typography variant="body2">
                  {t('orders.cashAtPickup.client.table', 'Table {{table}}', {
                    table: order.table_label,
                  })}
                </Typography>
              </Stack>
            ) : null}

            {deadlineLabel && !isPaid && !isFailed ? (
              <Stack direction="row" spacing={1} alignItems="center">
                <ScheduleOutlined fontSize="small" color="action" />
                <Typography variant="body2" color="text.secondary">
                  {t(
                    'orders.cashAtPickup.client.pickupBy',
                    'Pickup target: {{time}}',
                    { time: deadlineLabel }
                  )}
                </Typography>
              </Stack>
            ) : null}

            {!isPaid && !isFailed ? (
              <Typography variant="caption" color="text.secondary">
                {t(
                  'orders.cashAtPickup.client.graceNote',
                  'Pay cash directly to the store staff when you pick up. Unclaimed orders after the pickup window may count as a no-show.'
                )}
              </Typography>
            ) : null}

            {canDispute ? (
              <Alert
                severity="warning"
                sx={{ mt: 1 }}
                action={
                  <Button
                    color="inherit"
                    size="small"
                    startIcon={<GavelOutlined fontSize="small" />}
                    onClick={() => setDisputeOpen(true)}
                    data-testid="cash-pickup-dispute-btn"
                  >
                    {t(
                      'orders.cashAtPickup.dispute.cta',
                      'Dispute no-show strike'
                    )}
                  </Button>
                }
              >
                {t(
                  'orders.cashAtPickup.dispute.banner',
                  'This Cash at Pickup order was marked as a no-show. You have 24 hours to dispute the strike if there was a mistake.'
                )}
              </Alert>
            ) : null}

            {disputed ? (
              <Alert severity="info" sx={{ mt: 1 }}>
                {t(
                  'orders.cashAtPickup.dispute.pendingNotice',
                  'Dispute submitted. Our team will review it.'
                )}
              </Alert>
            ) : null}
          </Stack>
        </CardContent>
      </Card>

      <Dialog
        open={disputeOpen}
        onClose={() => !submitting && setDisputeOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {t('orders.cashAtPickup.dispute.dialogTitle', 'Dispute no-show strike')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t(
              'orders.cashAtPickup.dispute.dialogHelp',
              'Tell us briefly what happened (for example, the store was closed or you picked up the order).'
            )}
          </Typography>
          <TextField
            fullWidth
            multiline
            minRows={3}
            required
            label={t('orders.cashAtPickup.dispute.notesLabel', 'Explanation')}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={submitting}
            inputProps={{ 'data-testid': 'cash-pickup-dispute-notes' }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDisputeOpen(false)} disabled={submitting}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="contained"
            onClick={() => void handleSubmitDispute()}
            disabled={submitting || !notes.trim()}
            data-testid="cash-pickup-dispute-submit"
          >
            {t('orders.cashAtPickup.dispute.submit', 'Submit dispute')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default CashAtPickupClientCard;
