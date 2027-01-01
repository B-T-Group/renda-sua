import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../../hooks/useApiClient';
import SEOHead from '../../seo/SEOHead';

type Status = 'pending' | 'approved' | 'paid' | 'rejected' | 'cancelled';

interface AdminWithdrawalRequest {
  id: string;
  amount: number | string;
  currency: string;
  country_code: string | null;
  payout_method: 'bank_transfer' | 'cash_pickup' | 'mobile_wallet' | 'other';
  payout_details: string;
  note: string | null;
  status: Status;
  payment_reference: string | null;
  admin_note: string | null;
  rejection_reason: string | null;
  created_at: string;
  approved_at: string | null;
  paid_at: string | null;
  user?: {
    id: string;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    phone_number: string | null;
  } | null;
  account?: {
    id: string;
    available_balance?: number;
    withheld_balance?: number;
    business_location?: { name: string | null } | null;
  } | null;
  reservation?: { held: boolean; released: boolean; captured: boolean };
}

const TABS: Array<Status | 'all'> = ['pending', 'approved', 'paid', 'rejected', 'cancelled', 'all'];

function errMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { message?: string } } })?.response?.data;
  return data?.message || fallback;
}

const AdminWithdrawalRequestsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const apiClient = useApiClient();
  const [tab, setTab] = useState<Status | 'all'>('pending');
  const [rows, setRows] = useState<AdminWithdrawalRequest[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminWithdrawalRequest | null>(null);
  const [action, setAction] = useState<'paid' | 'reject' | null>(null);
  const [reference, setReference] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const locale = i18n.language?.startsWith('fr') ? 'fr-FR' : 'en-CA';
  const money = (amount: number | string, currency: string) => {
    try {
      return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 }).format(
        Number(amount)
      );
    } catch {
      return `${amount} ${currency}`;
    }
  };
  const date = (value: string | null) => (value ? new Date(value).toLocaleString(locale) : '—');

  const statusLabel = (s: Status) =>
    ({
      pending: t('withdrawalRequests.status.pending', 'Pending review'),
      approved: t('withdrawalRequests.status.approved', 'Approved, payment on the way'),
      paid: t('withdrawalRequests.status.paid', 'Paid'),
      rejected: t('withdrawalRequests.status.rejected', 'Rejected'),
      cancelled: t('withdrawalRequests.status.cancelled', 'Cancelled'),
    })[s];
  const methodLabel = (m: AdminWithdrawalRequest['payout_method']) =>
    ({
      bank_transfer: t('withdrawalRequests.method.bank_transfer', 'Bank transfer'),
      mobile_wallet: t('withdrawalRequests.method.mobile_wallet', 'Mobile wallet'),
      cash_pickup: t('withdrawalRequests.method.cash_pickup', 'Cash pickup'),
      other: t('withdrawalRequests.method.other', 'Other'),
    })[m];
  const statusColor = (s: Status): 'default' | 'info' | 'success' | 'error' | 'warning' =>
    s === 'pending' ? 'warning' : s === 'approved' ? 'info' : s === 'paid' ? 'success' : s === 'rejected' ? 'error' : 'default';

  const load = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get('/admin/withdrawal-requests', {
        params: { status: tab, limit: 100 },
      });
      setRows((res.data?.requests as AdminWithdrawalRequest[]) ?? []);
      setTotal(Number(res.data?.total ?? 0));
    } catch (err) {
      setError(errMessage(err, t('adminWithdrawalRequests.loadFailed', 'Could not load withdrawal requests.')));
    } finally {
      setLoading(false);
    }
  }, [apiClient, tab, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (row: AdminWithdrawalRequest) => {
    setSelected(row);
    setAction(null);
    setDialogError(null);
    setReference('');
    setAdminNote('');
    setReason('');
    if (!apiClient) return;
    try {
      const res = await apiClient.get(`/admin/withdrawal-requests/${row.id}`);
      if (res.data?.request) setSelected(res.data.request as AdminWithdrawalRequest);
    } catch {
      // keep list row
    }
  };

  const run = async (kind: 'approve' | 'paid' | 'reject') => {
    if (!apiClient || !selected) return;
    setDialogError(null);
    if (kind === 'paid' && reference.trim().length < 2) {
      setDialogError(t('adminWithdrawalRequests.referenceRequired', 'Enter the payment reference.'));
      return;
    }
    if (kind === 'reject' && reason.trim().length < 3) {
      setDialogError(t('adminWithdrawalRequests.reasonRequired', 'Enter a reason for the rejection.'));
      return;
    }
    setBusy(true);
    try {
      const path = `/admin/withdrawal-requests/${selected.id}`;
      const res =
        kind === 'approve'
          ? await apiClient.post(`${path}/approve`, {})
          : kind === 'paid'
            ? await apiClient.post(`${path}/mark-paid`, {
                reference: reference.trim(),
                note: adminNote.trim() || undefined,
              })
            : await apiClient.post(`${path}/reject`, { reason: reason.trim() });
      if (res.data?.request) setSelected(res.data.request as AdminWithdrawalRequest);
      setAction(null);
      await load();
      if (kind !== 'approve') setSelected(null);
    } catch (err) {
      setDialogError(errMessage(err, t('adminWithdrawalRequests.actionFailed', 'The action could not be completed.')));
    } finally {
      setBusy(false);
    }
  };

  const userName = (r: AdminWithdrawalRequest) =>
    [r.user?.first_name, r.user?.last_name].filter(Boolean).join(' ') || r.user?.email || '—';

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <SEOHead title={t('adminWithdrawalRequests.title', 'Withdrawal requests')} />
      <Typography variant="h4" fontWeight="bold" gutterBottom>
        {t('adminWithdrawalRequests.title', 'Withdrawal requests')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t(
          'adminWithdrawalRequests.subtitle',
          'Manual wallet withdrawals from markets without Mobile Money payouts. Approve, pay by hand, then mark as paid with the payment reference.'
        )}
      </Typography>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" sx={{ mb: 2 }}>
        {TABS.map((s) => (
          <Tab
            key={s}
            value={s}
            label={s === 'all' ? t('adminWithdrawalRequests.all', 'All') : statusLabel(s)}
          />
        ))}
      </Tabs>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {!loading && rows.length === 0 && !error ? (
        <Alert severity="info">{t('adminWithdrawalRequests.empty', 'No withdrawal requests here.')}</Alert>
      ) : (
        <TableContainer component={Card}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t('adminWithdrawalRequests.date', 'Requested')}</TableCell>
                <TableCell>{t('adminWithdrawalRequests.user', 'User')}</TableCell>
                <TableCell>{t('adminWithdrawalRequests.country', 'Country')}</TableCell>
                <TableCell align="right">{t('withdrawalRequests.amount', 'Amount')}</TableCell>
                <TableCell>{t('adminWithdrawalRequests.method', 'Method')}</TableCell>
                <TableCell>{t('adminWithdrawalRequests.status', 'Status')}</TableCell>
                <TableCell align="right">{t('common.actions', 'Actions')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} hover>
                  <TableCell>{date(r.created_at)}</TableCell>
                  <TableCell>
                    {userName(r)}
                    {r.account?.business_location?.name ? (
                      <Typography variant="caption" display="block" color="text.secondary">
                        {r.account.business_location.name}
                      </Typography>
                    ) : null}
                  </TableCell>
                  <TableCell>{r.country_code ?? '—'}</TableCell>
                  <TableCell align="right">{money(r.amount, r.currency)}</TableCell>
                  <TableCell>{methodLabel(r.payout_method)}</TableCell>
                  <TableCell>
                    <Chip size="small" color={statusColor(r.status)} label={statusLabel(r.status)} />
                  </TableCell>
                  <TableCell align="right">
                    <Button size="small" onClick={() => void openDetail(r)}>
                      {t('adminWithdrawalRequests.review', 'Review')}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {total > rows.length && (
        <Typography variant="caption" color="text.secondary">
          {t('adminWithdrawalRequests.showing', 'Showing {{shown}} of {{total}}', {
            shown: rows.length,
            total,
          })}
        </Typography>
      )}

      <Dialog open={!!selected} onClose={busy ? undefined : () => setSelected(null)} fullWidth maxWidth="sm">
        {selected && (
          <>
            <DialogTitle>
              {money(selected.amount, selected.currency)} · {statusLabel(selected.status)}
            </DialogTitle>
            <DialogContent>
              <Stack spacing={1.5} sx={{ mt: 1 }}>
                <Box>
                  <Typography variant="body2">
                    <strong>{t('adminWithdrawalRequests.user', 'User')}:</strong> {userName(selected)}
                  </Typography>
                  {selected.user?.email && (
                    <Typography variant="body2" color="text.secondary">{selected.user.email}</Typography>
                  )}
                  {selected.user?.phone_number && (
                    <Typography variant="body2" color="text.secondary">{selected.user.phone_number}</Typography>
                  )}
                </Box>
                <Typography variant="body2">
                  <strong>{t('adminWithdrawalRequests.method', 'Method')}:</strong> {methodLabel(selected.payout_method)}
                </Typography>
                <Box>
                  <Typography variant="body2">
                    <strong>{t('withdrawalRequests.details', 'Payout details')}:</strong>
                  </Typography>
                  <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{selected.payout_details}</Typography>
                </Box>
                {selected.note && (
                  <Typography variant="body2">
                    <strong>{t('withdrawalRequests.note', 'Note (optional)')}:</strong> {selected.note}
                  </Typography>
                )}
                <Typography variant="body2" color="text.secondary">
                  {t('adminWithdrawalRequests.date', 'Requested')}: {date(selected.created_at)}
                  {selected.approved_at ? ` · ${t('adminWithdrawalRequests.approvedAt', 'Approved')}: ${date(selected.approved_at)}` : ''}
                  {selected.paid_at ? ` · ${t('withdrawalRequests.status.paid', 'Paid')}: ${date(selected.paid_at)}` : ''}
                </Typography>
                {selected.payment_reference && (
                  <Typography variant="body2">
                    <strong>{t('adminWithdrawalRequests.reference', 'Payment reference')}:</strong> {selected.payment_reference}
                  </Typography>
                )}
                {selected.rejection_reason && (
                  <Typography variant="body2">
                    <strong>{t('adminWithdrawalRequests.reason', 'Rejection reason')}:</strong> {selected.rejection_reason}
                  </Typography>
                )}
                {selected.reservation && (
                  <Alert
                    severity={
                      selected.reservation.held &&
                      (selected.status === 'paid'
                        ? selected.reservation.captured
                        : selected.status === 'rejected' || selected.status === 'cancelled'
                          ? selected.reservation.released
                          : !selected.reservation.released)
                        ? 'success'
                        : 'warning'
                    }
                  >
                    {selected.reservation.captured
                      ? t('adminWithdrawalRequests.ledgerCaptured', 'Wallet debited for this withdrawal.')
                      : selected.reservation.released
                        ? t('adminWithdrawalRequests.ledgerReleased', 'Reserved amount returned to the wallet.')
                        : selected.reservation.held
                          ? t('adminWithdrawalRequests.ledgerHeld', 'Amount reserved in the wallet.')
                          : t('adminWithdrawalRequests.ledgerMissing', 'Amount not reserved yet.')}
                  </Alert>
                )}

                {action === 'paid' && (
                  <Stack spacing={1.5}>
                    <Alert severity="info">
                      {t(
                        'adminWithdrawalRequests.paidHint',
                        'Only mark as paid after you have sent {{amount}} to the user.',
                        { amount: money(selected.amount, selected.currency) }
                      )}
                    </Alert>
                    <TextField
                      label={t('adminWithdrawalRequests.reference', 'Payment reference')}
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      inputProps={{ maxLength: 200 }}
                      autoFocus
                      fullWidth
                    />
                    <TextField
                      label={t('adminWithdrawalRequests.adminNote', 'Internal note (optional)')}
                      value={adminNote}
                      onChange={(e) => setAdminNote(e.target.value)}
                      inputProps={{ maxLength: 1000 }}
                      fullWidth
                    />
                  </Stack>
                )}
                {action === 'reject' && (
                  <TextField
                    label={t('adminWithdrawalRequests.reason', 'Rejection reason')}
                    helperText={t('adminWithdrawalRequests.reasonHint', 'Shown to the user. The reserved amount goes back to their wallet.')}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    inputProps={{ maxLength: 1000 }}
                    multiline
                    minRows={2}
                    autoFocus
                    fullWidth
                  />
                )}
                {dialogError && <Alert severity="error">{dialogError}</Alert>}
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => (action ? setAction(null) : setSelected(null))} disabled={busy}>
                {action ? t('common.back', 'Back') : t('common.close', 'Close')}
              </Button>
              {!action && selected.status === 'pending' && (
                <Button variant="contained" onClick={() => void run('approve')} disabled={busy}>
                  {t('adminWithdrawalRequests.approve', 'Approve')}
                </Button>
              )}
              {!action && selected.status === 'approved' && (
                <Button variant="contained" color="success" onClick={() => setAction('paid')} disabled={busy}>
                  {t('adminWithdrawalRequests.markPaid', 'Mark as paid')}
                </Button>
              )}
              {!action && (selected.status === 'pending' || selected.status === 'approved') && (
                <Button color="error" onClick={() => setAction('reject')} disabled={busy}>
                  {t('adminWithdrawalRequests.reject', 'Reject')}
                </Button>
              )}
              {action === 'paid' && (
                <Button variant="contained" color="success" onClick={() => void run('paid')} disabled={busy}>
                  {t('adminWithdrawalRequests.confirmPaid', 'Confirm payment')}
                </Button>
              )}
              {action === 'reject' && (
                <Button variant="contained" color="error" onClick={() => void run('reject')} disabled={busy}>
                  {t('adminWithdrawalRequests.confirmReject', 'Confirm rejection')}
                </Button>
              )}
            </DialogActions>
          </>
        )}
      </Dialog>
    </Container>
  );
};

export default AdminWithdrawalRequestsPage;
