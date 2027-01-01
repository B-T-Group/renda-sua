import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../hooks/useApiClient';

export type WithdrawalPayoutMode = 'mobile_money' | 'stripe' | 'manual_request';
export type WithdrawalPayoutMethod = 'bank_transfer' | 'cash_pickup' | 'mobile_wallet' | 'other';
export type WithdrawalRequestStatus = 'pending' | 'approved' | 'paid' | 'rejected' | 'cancelled';

export interface WithdrawalRequestRow {
  id: string;
  account_id: string;
  amount: number | string;
  currency: string;
  payout_method: WithdrawalPayoutMethod;
  payout_details: string;
  note: string | null;
  status: WithdrawalRequestStatus;
  payment_reference: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export interface WithdrawalOptions {
  mode: WithdrawalPayoutMode;
  countryCode: string | null;
  currency: string;
  availableBalance: number;
  minAmount: number;
  requirePin: boolean;
  payoutMethods: WithdrawalPayoutMethod[];
  openRequests: WithdrawalRequestRow[];
}

const METHODS: WithdrawalPayoutMethod[] = ['bank_transfer', 'mobile_wallet', 'cash_pickup', 'other'];

function newIdempotencyKey(): string {
  return `mwr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function apiError(err: unknown): { code?: string; message?: string } {
  const data = (err as { response?: { data?: { error?: string; message?: string } } })?.response?.data;
  return { code: data?.error, message: data?.message };
}

/**
 * Decides which withdrawal dialog to open. Only asks the API when the user taps
 * Withdraw (no prefetch). Stripe-rail wallets keep the Stripe dialog. If the
 * options call fails, falls back to the existing Mobile Money dialog.
 */
export function useManualWithdrawalGate(isStripeRail: boolean) {
  const apiClient = useApiClient();
  const [manualOpen, setManualOpen] = useState(false);
  const [options, setOptions] = useState<WithdrawalOptions | null>(null);
  const [resolving, setResolving] = useState(false);

  const resolve = useCallback(
    async (accountId: string | undefined, openStandard: () => void) => {
      if (isStripeRail || !apiClient || !accountId) {
        openStandard();
        return;
      }
      if (resolving) return;
      setResolving(true);
      try {
        const res = await apiClient.get(`/accounts/${accountId}/withdrawal-options`);
        const data = res.data?.data as WithdrawalOptions | undefined;
        if (data?.mode === 'manual_request') {
          setOptions(data);
          setManualOpen(true);
        } else {
          openStandard();
        }
      } catch {
        openStandard();
      } finally {
        setResolving(false);
      }
    },
    [apiClient, isStripeRail, resolving]
  );

  return {
    resolve,
    manualOpen,
    options,
    closeManual: () => setManualOpen(false),
  };
}

export interface ManualWithdrawalRequestDialogProps {
  open: boolean;
  accountId: string | undefined;
  currency: string;
  options: WithdrawalOptions | null;
  onClose: () => void;
  onChanged: (message: string) => void;
}

const ManualWithdrawalRequestDialog: React.FC<ManualWithdrawalRequestDialogProps> = ({
  open,
  accountId,
  currency,
  options,
  onClose,
  onChanged,
}) => {
  const { t, i18n } = useTranslation();
  const apiClient = useApiClient();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<WithdrawalPayoutMethod>('bank_transfer');
  const [details, setDetails] = useState('');
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [requests, setRequests] = useState<WithdrawalRequestRow[]>([]);
  const [idemKey, setIdemKey] = useState(newIdempotencyKey);
  // Available balance can change while the dialog is open (e.g. after a cancel).
  const [availableOverride, setAvailableOverride] = useState<number | null>(null);

  const available = availableOverride ?? options?.availableBalance ?? 0;
  const minAmount = options?.minAmount ?? 150;
  const requirePin = options?.requirePin === true;
  const cur = (options?.currency || currency || 'XAF').toUpperCase();
  const locale = i18n.language?.startsWith('fr') ? 'fr-FR' : 'en-US';
  const money = useCallback(
    (value: number, c = cur) => {
      try {
        return new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: c,
          minimumFractionDigits: 0,
          maximumFractionDigits: 2,
        }).format(value);
      } catch {
        return `${value} ${c}`;
      }
    },
    [locale, cur]
  );

  const loadRequests = useCallback(async () => {
    if (!apiClient || !accountId) return;
    try {
      const res = await apiClient.get('/withdrawal-requests', { params: { accountId } });
      setRequests((res.data?.data as WithdrawalRequestRow[]) ?? []);
    } catch {
      setRequests(options?.openRequests ?? []);
    }
  }, [apiClient, accountId, options]);

  useEffect(() => {
    if (!open) return;
    setAmount('');
    setMethod('bank_transfer');
    setDetails('');
    setNote('');
    setPin('');
    setError(null);
    setIdemKey(newIdempotencyKey());
    setAvailableOverride(null);
    setRequests(options?.openRequests ?? []);
    void loadRequests();
  }, [open, options, loadRequests]);

  const methodLabel = (m: WithdrawalPayoutMethod) =>
    ({
      bank_transfer: t('withdrawalRequests.method.bank_transfer', 'Bank transfer'),
      mobile_wallet: t('withdrawalRequests.method.mobile_wallet', 'Mobile wallet'),
      cash_pickup: t('withdrawalRequests.method.cash_pickup', 'Cash pickup'),
      other: t('withdrawalRequests.method.other', 'Other'),
    })[m];

  const statusLabel = (s: WithdrawalRequestStatus) =>
    ({
      pending: t('withdrawalRequests.status.pending', 'Pending review'),
      approved: t('withdrawalRequests.status.approved', 'Approved, payment on the way'),
      paid: t('withdrawalRequests.status.paid', 'Paid'),
      rejected: t('withdrawalRequests.status.rejected', 'Rejected'),
      cancelled: t('withdrawalRequests.status.cancelled', 'Cancelled'),
    })[s];

  const detailsHint =
    method === 'mobile_wallet'
      ? t('withdrawalRequests.detailsHintMobile', 'Mobile wallet phone number and account name')
      : method === 'bank_transfer'
        ? t('withdrawalRequests.detailsHintBank', 'Bank name, account holder and account number')
        : method === 'cash_pickup'
          ? t('withdrawalRequests.detailsHintCash', 'City and a contact name for the cash pickup')
          : t('withdrawalRequests.detailsHintOther', 'Tell us how you want to receive the money');

  const parsedAmount = useMemo(() => Number(amount.replace(',', '.')), [amount]);

  const submit = async () => {
    if (!apiClient || !accountId) return;
    setError(null);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError(t('withdrawalRequests.invalidAmount', 'Enter a valid amount.'));
      return;
    }
    if (parsedAmount < minAmount) {
      setError(
        t('withdrawalRequests.minAmount', 'The minimum withdrawal is {{amount}}.', {
          amount: money(minAmount),
        })
      );
      return;
    }
    if (parsedAmount > available) {
      setError(t('withdrawalRequests.insufficient', 'This amount is more than your available balance.'));
      return;
    }
    if (details.trim().length < 3) {
      setError(t('withdrawalRequests.detailsRequired', 'Enter where we should send the money.'));
      return;
    }
    if (method === 'mobile_wallet' && details.replace(/\D/g, '').length < 8) {
      setError(
        t('withdrawalRequests.mobilePhoneRequired', 'Enter the mobile wallet phone number in the payout details.')
      );
      return;
    }
    if (requirePin && !/^\d{4}$/.test(pin)) {
      setError(t('withdrawalRequests.pinRequired', 'Enter your 4-digit withdrawal PIN.'));
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post('/withdrawal-requests', {
        accountId,
        amount: Math.round(parsedAmount * 100) / 100,
        payoutMethod: method,
        payoutDetails: details.trim(),
        note: note.trim() || undefined,
        withdrawalPin: requirePin ? pin : undefined,
        idempotencyKey: idemKey,
      });
      onChanged(
        t('withdrawalRequests.created', 'Withdrawal request sent. The amount is reserved until it is processed.')
      );
      onClose();
    } catch (err) {
      const { code, message } = apiError(err);
      if (code === 'INSUFFICIENT_FUNDS') {
        setError(t('withdrawalRequests.insufficient', 'This amount is more than your available balance.'));
      } else if (code === 'INVALID_WITHDRAWAL_PIN' || code === 'WITHDRAWAL_PIN_REQUIRED') {
        setError(t('withdrawalRequests.pinInvalid', 'Incorrect withdrawal PIN.'));
      } else {
        setError(message || t('withdrawalRequests.failed', 'The request could not be sent. Try again.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const cancelRequest = async (id: string) => {
    if (!apiClient) return;
    setCancellingId(id);
    setError(null);
    try {
      await apiClient.post(`/withdrawal-requests/${id}/cancel`, {});
      await Promise.all([loadRequests(), refreshAvailable()]);
      onChanged(
        t('withdrawalRequests.cancelled', 'Withdrawal request cancelled. The amount is back in your wallet.')
      );
    } catch (err) {
      setError(apiError(err).message || t('withdrawalRequests.cancelFailed', 'The request could not be cancelled.'));
      await loadRequests();
    } finally {
      setCancellingId(null);
    }
  };

  /** Re-reads the available balance after a cancel released a reservation. */
  const refreshAvailable = useCallback(async () => {
    if (!apiClient || !accountId) return;
    try {
      const res = await apiClient.get(`/accounts/${accountId}/withdrawal-options`);
      const data = res.data?.data as WithdrawalOptions | undefined;
      if (data && Number.isFinite(Number(data.availableBalance))) {
        setAvailableOverride(Number(data.availableBalance));
      }
    } catch {
      // keep the last known balance
    }
  }, [apiClient, accountId]);

  const openRequests = requests.filter((r) => r.status === 'pending' || r.status === 'approved');
  const pastRequests = requests
    .filter((r) => r.status !== 'pending' && r.status !== 'approved')
    .slice(0, 5);

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t('withdrawalRequests.title', 'Request a withdrawal')}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {t(
              'withdrawalRequests.intro',
              'Mobile Money withdrawals are not available in your country yet. Send a request and our team will pay you manually.'
            )}
          </Typography>
          <Typography variant="body2">
            {t('withdrawalRequests.available', 'Available: {{amount}}', { amount: money(available) })}
          </Typography>

          {openRequests.length > 0 && (
            <Box>
              <Typography variant="subtitle2" gutterBottom>
                {t('withdrawalRequests.openTitle', 'Your open requests')}
              </Typography>
              <Stack spacing={1}>
                {openRequests.map((r) => (
                  <Box
                    key={r.id}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      border: '1px solid',
                      borderColor: 'divider',
                      borderRadius: 1,
                      p: 1,
                    }}
                  >
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="body2">
                        {money(Number(r.amount), r.currency)} · {methodLabel(r.payout_method)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {statusLabel(r.status)}
                      </Typography>
                    </Box>
                    {r.status === 'pending' && (
                      <Button
                        size="small"
                        disabled={!!cancellingId}
                        onClick={() => void cancelRequest(r.id)}
                      >
                        {t('withdrawalRequests.cancelRequest', 'Cancel request')}
                      </Button>
                    )}
                  </Box>
                ))}
              </Stack>
            </Box>
          )}

          <TextField
            label={t('withdrawalRequests.amount', 'Amount')}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputProps={{ inputMode: 'decimal' }}
            disabled={submitting}
            fullWidth
          />
          <TextField
            select
            label={t('withdrawalRequests.methodLabel', 'How should we pay you?')}
            value={method}
            onChange={(e) => setMethod(e.target.value as WithdrawalPayoutMethod)}
            disabled={submitting}
            fullWidth
          >
            {METHODS.map((m) => (
              <MenuItem key={m} value={m}>
                {methodLabel(m)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label={t('withdrawalRequests.details', 'Payout details')}
            helperText={detailsHint}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            inputProps={{ maxLength: 500 }}
            multiline
            minRows={2}
            disabled={submitting}
            fullWidth
          />
          <TextField
            label={t('withdrawalRequests.note', 'Note (optional)')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            inputProps={{ maxLength: 500 }}
            disabled={submitting}
            fullWidth
          />
          {requirePin && (
            <TextField
              label={t('withdrawalRequests.pin', 'Withdrawal PIN')}
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              inputProps={{ inputMode: 'numeric', maxLength: 4 }}
              disabled={submitting}
              fullWidth
            />
          )}
          {error && <Alert severity="error">{error}</Alert>}

          {pastRequests.length > 0 && (
            <Box>
              <Divider sx={{ mb: 1 }} />
              <Typography variant="subtitle2" gutterBottom>
                {t('withdrawalRequests.historyTitle', 'Past requests')}
              </Typography>
              {pastRequests.map((r) => (
                <Box key={r.id} sx={{ mb: 0.5 }}>
                  <Typography variant="body2">
                    {money(Number(r.amount), r.currency)} · {statusLabel(r.status)}
                    {r.status === 'paid' && r.payment_reference
                      ? ` · ${t('withdrawalRequests.reference', 'Ref. {{reference}}', {
                          reference: r.payment_reference,
                        })}`
                      : ''}
                  </Typography>
                  {r.status === 'rejected' && r.rejection_reason && (
                    <Typography variant="caption" color="text.secondary">
                      {r.rejection_reason}
                    </Typography>
                  )}
                </Box>
              ))}
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={submitting}>
          {t('common.close', 'Close')}
        </Button>
        <Button variant="contained" onClick={() => void submit()} disabled={submitting}>
          {t('withdrawalRequests.submit', 'Send request')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ManualWithdrawalRequestDialog;
