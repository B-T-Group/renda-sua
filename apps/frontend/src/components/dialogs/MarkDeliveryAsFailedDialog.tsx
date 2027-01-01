import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FailureReason,
  useFailedDeliveries,
} from '../../hooks/useFailedDeliveries';
import type { OrderData } from '../../hooks/useOrderById';
import {
  formatCashAmount,
  isCashAtDeliveryOrder,
  resolveMerchantCashAmount,
  type CashAtDeliveryOrderLike,
} from '../../utils/cashAtDelivery';
import {
  deliveryProblemLabel,
  deliveryProblemReasons,
  isDeliveryProblemValid,
  type DeliveryProblemReimbursement,
} from '../../utils/deliveryProblem';

interface MarkDeliveryAsFailedDialogProps {
  open: boolean;
  order: OrderData;
  onClose: () => void;
  onConfirm: (
    failureReasonId: string,
    notes?: string
  ) => Promise<DeliveryProblemReimbursement | void>;
  loading?: boolean;
}

const MarkDeliveryAsFailedDialog: React.FC<MarkDeliveryAsFailedDialogProps> = ({
  open,
  order,
  onClose,
  onConfirm,
  loading = false,
}) => {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const small = useMediaQuery(theme.breakpoints.down('sm'));
  const { getFailureReasons } = useFailedDeliveries();
  const [reasons, setReasons] = useState<FailureReason[]>([]);
  const [reasonsLoading, setReasonsLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [notes, setNotes] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reimbursed, setReimbursed] =
    useState<DeliveryProblemReimbursement | null>(null);
  const lock = useRef(false);
  const language = i18n?.language ?? 'fr';
  const lang = language.startsWith('fr') ? 'fr' : 'en';
  const busy = loading || submitting;

  useEffect(() => {
    if (!open) {
      setSelectedId('');
      setNotes('');
      setConfirming(false);
      setError(null);
      setReimbursed(null);
      return;
    }
    let active = true;
    setReasonsLoading(true);
    setLoadError(false);
    getFailureReasons(lang)
      .then((list) => {
        if (!active) return;
        setReasons(list);
        setLoadError(list.filter((r) => r.is_active !== false).length === 0);
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setReasonsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, lang, attempt, getFailureReasons]);

  const visibleReasons = deliveryProblemReasons(reasons, order);
  const selected = visibleReasons.find((r) => r.id === selectedId);
  const valid = isDeliveryProblemValid(selected, notes);
  const label = (r: FailureReason) =>
    deliveryProblemLabel(r, lang, (key) => String(t(key)));

  const handleConfirm = async () => {
    if (!confirming || !selected || !valid || lock.current) return;
    lock.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const result = await onConfirm(selected.id, notes.trim() || undefined);
      if (result) setReimbursed(result);
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : String(t('agentDeliveryProblem.submitError'))
      );
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  };

  const cash = isCashAtDeliveryOrder(order);
  const cashOrder = order as unknown as CashAtDeliveryOrderLike;
  const amount = cash ? resolveMerchantCashAmount(cashOrder) : 0;
  const notesLabel = t(
    selected?.reason_key === 'other'
      ? 'agentDeliveryProblem.notesRequired'
      : 'agentDeliveryProblem.notesOptional'
  );

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      maxWidth="sm"
      fullWidth
      sx={
        small
          ? {
              '& .MuiDialog-container': { alignItems: 'flex-end' },
              '& .MuiDialog-paper': {
                m: 0,
                width: '100%',
                maxWidth: '100%',
                maxHeight: '90%',
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
              },
            }
          : undefined
      }
    >
      <DialogTitle>
        {reimbursed
          ? reimbursed.status === 'approved'
            ? t('agentDeliveryProblem.approvedCredited', {
                amount: formatCashAmount(
                  reimbursed.amount,
                  reimbursed.currency,
                  lang === 'fr'
                ),
              })
            : reimbursed.status === 'rejected'
              ? t('agentDeliveryProblem.rejectedResult')
              : t('agentDeliveryProblem.reimbursed', {
                  amount: formatCashAmount(
                    reimbursed.amount,
                    reimbursed.currency,
                    lang === 'fr'
                  ),
                })
          : t(
              confirming
                ? 'agentDeliveryProblem.confirmTitle'
                : 'agentDeliveryProblem.title'
            )}
        <Typography variant="body2" color="text.secondary">
          #{order.order_number}
        </Typography>
      </DialogTitle>
      <DialogContent>
        {reimbursed ? (
          <Stack
            spacing={2}
            sx={{ mt: 1 }}
            data-testid="delivery-problem-reimbursed"
            role="status"
          >
            <Typography color="text.secondary">
              {t('agentDeliveryProblem.completed')}
            </Typography>
            <Typography>{t('agentDeliveryProblem.returnItem')}</Typography>
            {!reimbursed.status || reimbursed.status === 'pending' ? (
              <Typography color="text.secondary">
                {t('agentDeliveryProblem.pendingReview')}
              </Typography>
            ) : null}
            {reimbursed.status === 'rejected' && reimbursed.rejection_reason ? (
              <Typography color="text.secondary">
                {t('agentDeliveryProblem.rejectionReason', {
                  reason: reimbursed.rejection_reason,
                })}
              </Typography>
            ) : null}
          </Stack>
        ) : !confirming ? (
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                {t('agentDeliveryProblem.question')}
              </Typography>
              {reasonsLoading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
                  <CircularProgress size={24} />
                </Box>
              ) : loadError ? (
                <Alert
                  severity="error"
                  action={
                    <Button
                      color="inherit"
                      onClick={() => setAttempt((n) => n + 1)}
                    >
                      {t('agentDeliveryProblem.retry')}
                    </Button>
                  }
                >
                  {t('agentDeliveryProblem.loadError')}
                </Alert>
              ) : (
                <RadioGroup
                  aria-label={String(t('agentDeliveryProblem.question'))}
                  value={selectedId}
                  onChange={(e) => setSelectedId(e.target.value)}
                >
                  {visibleReasons.map((reason) => (
                    <FormControlLabel
                      key={reason.id}
                      value={reason.id}
                      control={<Radio />}
                      label={label(reason)}
                      sx={{
                        m: 0,
                        mb: 1,
                        pr: 1,
                        border: '1px solid',
                        borderColor:
                          selectedId === reason.id ? 'primary.main' : 'divider',
                        borderRadius: 1,
                      }}
                    />
                  ))}
                </RadioGroup>
              )}
            </Box>
            {!reasonsLoading && !loadError ? (
              <TextField
                label={notesLabel}
                multiline
                minRows={2}
                fullWidth
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                inputProps={{ maxLength: 1000 }}
              />
            ) : null}
          </Stack>
        ) : (
          <Stack
            spacing={2}
            sx={{ mt: 1 }}
            data-testid="delivery-problem-confirmation"
          >
            <Typography>
              <strong>{t('agentDeliveryProblem.reason')}</strong>{' '}
              {selected ? label(selected) : ''}
            </Typography>
            {notes.trim() ? (
              <Typography sx={{ whiteSpace: 'pre-wrap' }}>
                <strong>{t('agentDeliveryProblem.note')}</strong> {notes.trim()}
              </Typography>
            ) : null}
            <Typography color="text.secondary">
              {t('agentDeliveryProblem.confirmBody')}
            </Typography>
            <Alert severity="info">
              <Typography variant="body2">
                {t('agentDeliveryProblem.returnItem')}
              </Typography>
              {cash && cashOrder.merchant_cash_paid_at !== null ? (
                <Typography variant="body2" sx={{ mt: 1 }}>
                  {cashOrder.merchant_cash_paid_at && amount > 0
                    ? t('agentDeliveryProblem.reimbursement', {
                        amount: formatCashAmount(
                          amount,
                          order.currency || 'XAF',
                          lang === 'fr'
                        ),
                      })
                    : t('agentDeliveryProblem.reimbursementGeneric')}
                </Typography>
              ) : null}
            </Alert>
            {error ? <Alert severity="error">{error}</Alert> : null}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {reimbursed ? (
          <Button type="button" variant="contained" onClick={onClose}>
            {t('agentDeliveryProblem.done')}
          </Button>
        ) : (
          <>
            <Button
              type="button"
              color="inherit"
              disabled={busy}
              onClick={() => {
                if (confirming) {
                  setConfirming(false);
                  setError(null);
                } else onClose();
              }}
            >
              {t(
                confirming
                  ? 'agentDeliveryProblem.back'
                  : 'agentDeliveryProblem.cancel'
              )}
            </Button>
            <Button
              type="button"
              onClick={() =>
                confirming ? void handleConfirm() : setConfirming(true)
              }
              variant="contained"
              color={confirming ? 'error' : 'primary'}
              disabled={busy || !valid || reasonsLoading}
            >
              {busy ? (
                <CircularProgress size={20} color="inherit" />
              ) : (
                t(
                  confirming
                    ? 'agentDeliveryProblem.confirm'
                    : 'agentDeliveryProblem.continue'
                )
              )}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default MarkDeliveryAsFailedDialog;
