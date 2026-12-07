import { CheckCircle, Inventory2Outlined } from '@mui/icons-material';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  fetchFailedDeliveryReturn,
  setFailedDeliveryReturn,
  useFailedDeliveryReturn,
} from '../../../hooks/useFailedDeliveryReturn';
import { useApiClient } from '../../../hooks/useApiClient';
import {
  amountTakenBack,
  buildDisputeNote,
  canSendDispute,
  DISPUTE_CHOICES,
  earningsAtStake,
  orderMayHaveReturn,
  returnAgentFirstName,
  returnItemLines,
  sellerReturnKind,
  type DisputeChoice,
  type FailedDeliveryAcceptResponse,
  type FailedDeliveryDisputeResponse,
  type FailedDeliveryReturn,
} from '../../../utils/failedDeliveryReturn';
import { formatMoney } from '../../../utils/money';

type SheetOrder = Parameters<typeof returnItemLines>[0] &
  Parameters<typeof returnAgentFirstName>[0] & {
    id: string;
    order_number: string;
  };

export type ReturnDialogView = 'question' | 'dispute' | 'accepted' | 'disputed';

const CHOICE_KEY: Record<DisputeChoice, string> = {
  missing: 'failedReturn.seller.choiceMissing',
  damaged: 'failedReturn.seller.choiceDamaged',
  wrong: 'failedReturn.seller.choiceWrong',
};

interface ReturnDialogProps {
  open: boolean;
  onClose: () => void;
  order: SheetOrder;
  ret: FailedDeliveryReturn;
  initialView?: ReturnDialogView;
}

/** "Is the item back at your store?": Accept, or a short "What is wrong?" form. */
export const ReturnDialog: React.FC<ReturnDialogProps> = ({
  open,
  onClose,
  order,
  ret,
  initialView = 'question',
}) => {
  const { t } = useTranslation();
  const api = useApiClient();
  const [view, setView] = useState<ReturnDialogView>(initialView);
  const [choice, setChoice] = useState<DisputeChoice | null>(null);
  const [line, setLine] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shortfall, setShortfall] = useState(0);

  const number = ret.order_number || order.order_number;
  const agent = returnAgentFirstName(order);
  const money = formatMoney(ret.clawback_amount, ret.currency);
  const stake = earningsAtStake(ret);

  /** After a failed answer: if someone else already answered, show that state instead of a retry. */
  const recoverFromError = async () => {
    try {
      const latest = await fetchFailedDeliveryReturn(api, order.id, {
        force: true,
      });
      if (latest && latest.state !== ret.state) {
        onClose();
        return;
      }
    } catch {
      // keep the retry message below
    }
    setFailed(true);
  };

  const accept = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const res = await api.post<FailedDeliveryAcceptResponse>(
        `/failed-delivery-returns/order/${order.id}/accept`,
        {}
      );
      setShortfall(res.data.clawback_shortfall ?? 0);
      setView('accepted');
      setFailedDeliveryReturn(order.id, { ...ret, state: res.data.state });
    } catch {
      await recoverFromError();
    } finally {
      setBusy(false);
    }
  };

  const dispute = async () => {
    if (busy || !canSendDispute(choice, line)) return;
    setBusy(true);
    setFailed(false);
    try {
      const res = await api.post<FailedDeliveryDisputeResponse>(
        `/failed-delivery-returns/order/${order.id}/dispute`,
        { note: buildDisputeNote(choice, line) }
      );
      setView('disputed');
      setFailedDeliveryReturn(order.id, { ...ret, state: res.data.state });
    } catch {
      await recoverFromError();
    } finally {
      setBusy(false);
    }
  };

  const doneText = (() => {
    if (view === 'disputed') return t('failedReturn.seller.disputed');
    if (!stake) return t('failedReturn.seller.acceptedThanks');
    const taken = amountTakenBack(ret.clawback_amount, shortfall);
    if (taken <= 0) {
      return t('failedReturn.seller.takenBackNone', { amount: money });
    }
    return t(
      shortfall > 0
        ? 'failedReturn.seller.takenBackShort'
        : 'failedReturn.seller.takenBack',
      { amount: formatMoney(taken, ret.currency) }
    );
  })();

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      fullWidth
      maxWidth="xs"
      PaperProps={{
        sx: { mx: 1, width: 'calc(100% - 16px)' },
      }}
    >
      {view === 'question' ? (
        <>
          <DialogTitle>{t('failedReturn.seller.questionTitle')}</DialogTitle>
          <DialogContent>
            <Stack spacing={2}>
              <Typography variant="body2" color="text.secondary">
                {agent
                  ? t('failedReturn.seller.bodyAgent', { agent, number })
                  : t('failedReturn.seller.bodyNoAgent', { number })}
              </Typography>
              <Stack spacing={1}>
                {returnItemLines(order).map((l) => (
                  <Stack
                    key={l.id}
                    direction="row"
                    spacing={1.5}
                    alignItems="center"
                  >
                    <Avatar
                      variant="rounded"
                      src={l.imageUrl ?? undefined}
                      alt=""
                      sx={{ width: 44, height: 44 }}
                    >
                      <Inventory2Outlined fontSize="small" />
                    </Avatar>
                    <Typography
                      variant="body2"
                      color="text.primary"
                      sx={{ flex: 1, minWidth: 0 }}
                      noWrap
                      title={l.name}
                    >
                      {l.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {t('failedReturn.seller.quantity', { count: l.quantity })}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
              {stake ? (
                <Box
                  sx={{
                    bgcolor: 'accent.tint',
                    color: 'accent.text',
                    borderRadius: 1,
                    p: 1.5,
                    width: '100%',
                    boxSizing: 'border-box',
                  }}
                >
                  <Typography variant="body2" color="inherit" fontWeight={600}>
                    {t('failedReturn.seller.earnings', { amount: money })}
                  </Typography>
                </Box>
              ) : null}
              {failed ? (
                <Typography variant="body2" color="error" role="alert">
                  {t('failedReturn.seller.error')}
                </Typography>
              ) : null}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ flexDirection: 'column', gap: 1, p: 2 }}>
            <Button
              fullWidth
              variant="contained"
              onClick={() => void accept()}
              disabled={busy}
            >
              {t('failedReturn.seller.accept')}
            </Button>
            <Button
              fullWidth
              variant="outlined"
              onClick={() => setView('dispute')}
              disabled={busy}
              sx={{ ml: '0 !important' }}
            >
              {t('failedReturn.seller.problem')}
            </Button>
          </DialogActions>
        </>
      ) : null}

      {view === 'dispute' ? (
        <>
          <DialogTitle>{t('failedReturn.seller.disputeTitle')}</DialogTitle>
          <DialogContent>
            <Stack spacing={1.5}>
              <RadioGroup
                value={choice ?? ''}
                onChange={(e) => setChoice(e.target.value as DisputeChoice)}
              >
                {DISPUTE_CHOICES.map((c) => (
                  <FormControlLabel
                    key={c}
                    value={c}
                    control={<Radio />}
                    label={t(CHOICE_KEY[c])}
                  />
                ))}
              </RadioGroup>
              <TextField
                size="small"
                fullWidth
                label={t('failedReturn.seller.detailPlaceholder')}
                value={line}
                onChange={(e) => setLine(e.target.value)}
                disabled={busy}
                inputProps={{ maxLength: 300 }}
              />
              {failed ? (
                <Typography variant="body2" color="error" role="alert">
                  {t('failedReturn.seller.error')}
                </Typography>
              ) : null}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ flexDirection: 'column', gap: 1, p: 2 }}>
            <Button
              fullWidth
              variant="contained"
              onClick={() => void dispute()}
              disabled={busy || !canSendDispute(choice, line)}
            >
              {t('failedReturn.seller.send')}
            </Button>
            <Button
              fullWidth
              onClick={() => setView('question')}
              disabled={busy}
              sx={{ ml: '0 !important' }}
            >
              {t('failedReturn.seller.back')}
            </Button>
          </DialogActions>
        </>
      ) : null}

      {view === 'accepted' || view === 'disputed' ? (
        <>
          <DialogContent>
            <Stack spacing={2} alignItems="center" sx={{ pt: 2 }}>
              <CheckCircle color="success" sx={{ fontSize: 44 }} />
              <Typography variant="subtitle1" fontWeight={700} align="center">
                {doneText}
              </Typography>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button fullWidth variant="contained" onClick={onClose}>
              {t('failedReturn.seller.done')}
            </Button>
          </DialogActions>
        </>
      ) : null}
    </Dialog>
  );
};

interface SellerReturnSectionProps {
  order: SheetOrder & { current_status: string };
  /** False for staff (delegates): only the owner answers a return. */
  enabled?: boolean;
  /** Open the dialog as soon as the page shows (the "agent brought it back" notice). */
  autoOpen?: boolean;
}

/** The seller's status notice for a failed order's return, plus the answer dialog. */
const SellerReturnSection: React.FC<SellerReturnSectionProps> = ({
  order,
  enabled = true,
  autoOpen = true,
}) => {
  const { t } = useTranslation();
  const { value: ret } = useFailedDeliveryReturn(
    order.id,
    enabled && orderMayHaveReturn(order.current_status)
  );
  const kind = sellerReturnKind(ret);
  const [open, setOpen] = useState(false);
  const opened = useRef(false);

  useEffect(() => {
    if (autoOpen && kind === 'answer' && !opened.current) {
      opened.current = true;
      setOpen(true);
    }
  }, [autoOpen, kind]);

  if (!ret || kind === 'none') return null;
  const hub = ret.handover_reference?.trim() || '';

  let notice: React.ReactNode;
  if (kind === 'awaiting_handover') {
    notice = (
      <Alert severity="info" sx={{ mb: 2 }}>
        {t('failedReturn.seller.awaitingHandover')}
      </Alert>
    );
  } else if (kind === 'at_hub') {
    notice = (
      <Alert severity="info" sx={{ mb: 2 }}>
        {hub
          ? t('failedReturn.seller.atHub', { hub })
          : t('failedReturn.seller.atHubNoRef')}
      </Alert>
    );
  } else if (kind === 'answer') {
    notice = (
      <Paper
        variant="outlined"
        sx={{ mb: 2, p: 2, borderLeft: 4, borderLeftColor: 'primary.main' }}
      >
        <Stack spacing={1.5}>
          <Typography variant="h6" component="h2">
            {t('failedReturn.seller.questionTitle')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('failedReturn.seller.questionLead')}
          </Typography>
          <Button variant="contained" onClick={() => setOpen(true)}>
            {t('failedReturn.seller.checkItem')}
          </Button>
        </Stack>
      </Paper>
    );
  } else {
    notice = (
      <Alert severity={kind === 'accepted' ? 'success' : 'info'} sx={{ mb: 2 }}>
        {kind === 'accepted'
          ? t('failedReturn.seller.accepted')
          : kind === 'disputed'
          ? t('failedReturn.seller.disputed')
          : t('failedReturn.seller.closed')}
      </Alert>
    );
  }

  // One dialog for the whole life of the notice, so it keeps its "done" view after the answer.
  return (
    <>
      {notice}
      <ReturnDialog
        open={open}
        onClose={() => setOpen(false)}
        order={order}
        ret={ret}
      />
    </>
  );
};

export default SellerReturnSection;
