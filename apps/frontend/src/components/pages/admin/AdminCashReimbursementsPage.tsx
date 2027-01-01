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

type Status = 'pending' | 'approved' | 'rejected';

interface AdminCashReimbursement {
  id: string;
  order_id: string;
  amount: number | string;
  currency: string;
  country_code: string | null;
  status: Status;
  notes: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  order?: {
    id: string;
    order_number: string | null;
    current_status: string | null;
    merchant_cash_amount?: number | string | null;
    merchant_cash_paid_at?: string | null;
    failed_delivery?: {
      status: string | null;
      resolution_type: string | null;
      notes: string | null;
      failure_reason?: { reason_en: string | null; reason_fr: string | null } | null;
    } | null;
  } | null;
  agent?: {
    id: string;
    user?: {
      id: string;
      first_name: string | null;
      last_name: string | null;
      email: string | null;
      phone_number: string | null;
    } | null;
  } | null;
  reviewed_by_user?: { id: string; first_name: string | null; last_name: string | null } | null;
}

const TABS: Array<Status | 'all'> = ['pending', 'approved', 'rejected', 'all'];

function errMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { message?: string; error?: string } } })?.response?.data;
  return data?.message || data?.error || fallback;
}

const AdminCashReimbursementsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const apiClient = useApiClient();
  const [tab, setTab] = useState<Status | 'all'>('pending');
  const [rows, setRows] = useState<AdminCashReimbursement[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminCashReimbursement | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const fr = !!i18n.language?.startsWith('fr');
  const locale = fr ? 'fr-FR' : 'en-CA';
  const money = (amount: number | string, currency: string) => {
    try {
      return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 }).format(
        Number(amount)
      );
    } catch {
      return `${amount} ${currency}`;
    }
  };
  const date = (value: string | null | undefined) => (value ? new Date(value).toLocaleString(locale) : '—');

  const statusLabel = (s: Status) =>
    ({
      pending: t('agentCashReimbursements.status.pending', 'Pending review'),
      approved: t('agentCashReimbursements.status.approved', 'Approved, credited to wallet'),
      rejected: t('agentCashReimbursements.status.rejected', 'Rejected'),
    })[s];
  const statusColor = (s: Status): 'success' | 'error' | 'warning' =>
    s === 'pending' ? 'warning' : s === 'approved' ? 'success' : 'error';

  const load = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get('/admin/cash-reimbursements', {
        params: { status: tab, limit: 100 },
      });
      setRows((res.data?.reimbursements as AdminCashReimbursement[]) ?? []);
      setTotal(Number(res.data?.total ?? 0));
    } catch (err) {
      setError(errMessage(err, t('adminCashReimbursements.loadFailed', 'Could not load agent reimbursements.')));
    } finally {
      setLoading(false);
    }
  }, [apiClient, tab, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (row: AdminCashReimbursement) => {
    setSelected(row);
    setRejecting(false);
    setDialogError(null);
    setReason('');
    if (!apiClient) return;
    try {
      const res = await apiClient.get(`/admin/cash-reimbursements/${row.id}`);
      if (res.data?.reimbursement) setSelected(res.data.reimbursement as AdminCashReimbursement);
    } catch {
      // keep list row
    }
  };

  const run = async (kind: 'approve' | 'reject') => {
    if (!apiClient || !selected) return;
    setDialogError(null);
    if (kind === 'reject' && reason.trim().length < 3) {
      setDialogError(t('adminCashReimbursements.reasonRequired', 'Enter a reason for the rejection.'));
      return;
    }
    setBusy(true);
    try {
      const path = `/admin/cash-reimbursements/${selected.id}`;
      const res =
        kind === 'approve'
          ? await apiClient.post(`${path}/approve`, {})
          : await apiClient.post(`${path}/reject`, { reason: reason.trim() });
      if (res.data?.reimbursement) setSelected(res.data.reimbursement as AdminCashReimbursement);
      setRejecting(false);
      await load();
    } catch (err) {
      setDialogError(errMessage(err, t('adminCashReimbursements.actionFailed', 'The action could not be completed.')));
    } finally {
      setBusy(false);
    }
  };

  const agentName = (r: AdminCashReimbursement) =>
    [r.agent?.user?.first_name, r.agent?.user?.last_name].filter(Boolean).join(' ') || r.agent?.user?.email || '—';
  const failureReason = (r: AdminCashReimbursement) => {
    const fr_ = r.order?.failed_delivery?.failure_reason;
    return (fr ? fr_?.reason_fr : fr_?.reason_en) || '—';
  };

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <SEOHead title={t('adminCashReimbursements.title', 'Agent reimbursements')} />
      <Typography variant="h4" fontWeight="bold" gutterBottom>
        {t('adminCashReimbursements.title', 'Agent reimbursements')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t(
          'adminCashReimbursements.subtitle',
          'Cash the agent paid the business on a failed pay-on-delivery order. Approving credits the agent wallet once; rejecting credits nothing.'
        )}
      </Typography>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" sx={{ mb: 2 }}>
        {TABS.map((s) => (
          <Tab key={s} value={s} label={s === 'all' ? t('adminCashReimbursements.all', 'All') : statusLabel(s)} />
        ))}
      </Tabs>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {!loading && rows.length === 0 && !error ? (
        <Alert severity="info">{t('adminCashReimbursements.empty', 'No agent reimbursements here.')}</Alert>
      ) : (
        <TableContainer component={Card}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t('adminCashReimbursements.date', 'Requested')}</TableCell>
                <TableCell>{t('adminCashReimbursements.order', 'Order')}</TableCell>
                <TableCell>{t('adminCashReimbursements.agent', 'Agent')}</TableCell>
                <TableCell>{t('adminCashReimbursements.country', 'Country')}</TableCell>
                <TableCell align="right">{t('agentCashReimbursements.amount', 'Amount')}</TableCell>
                <TableCell>{t('adminCashReimbursements.status', 'Status')}</TableCell>
                <TableCell align="right">{t('common.actions', 'Actions')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} hover>
                  <TableCell>{date(r.created_at)}</TableCell>
                  <TableCell>{r.order?.order_number ? `#${r.order.order_number}` : '—'}</TableCell>
                  <TableCell>{agentName(r)}</TableCell>
                  <TableCell>{r.country_code ?? '—'}</TableCell>
                  <TableCell align="right">{money(r.amount, r.currency)}</TableCell>
                  <TableCell>
                    <Chip size="small" color={statusColor(r.status)} label={statusLabel(r.status)} />
                  </TableCell>
                  <TableCell align="right">
                    <Button size="small" onClick={() => void openDetail(r)}>
                      {r.status === 'pending'
                        ? t('adminCashReimbursements.review', 'Review')
                        : t('adminCashReimbursements.view', 'View')}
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
          {t('adminCashReimbursements.showing', 'Showing {{shown}} of {{total}}', { shown: rows.length, total })}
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
                <Typography variant="body2">
                  <strong>{t('adminCashReimbursements.order', 'Order')}:</strong>{' '}
                  {selected.order?.order_number ? `#${selected.order.order_number}` : '—'}
                  {selected.order?.current_status ? ` (${selected.order.current_status})` : ''}
                </Typography>
                <Box>
                  <Typography variant="body2">
                    <strong>{t('adminCashReimbursements.agent', 'Agent')}:</strong> {agentName(selected)}
                  </Typography>
                  {selected.agent?.user?.email && (
                    <Typography variant="body2" color="text.secondary">
                      {selected.agent.user.email}
                    </Typography>
                  )}
                  {selected.agent?.user?.phone_number && (
                    <Typography variant="body2" color="text.secondary">
                      {selected.agent.user.phone_number}
                    </Typography>
                  )}
                </Box>
                <Typography variant="body2">
                  <strong>{t('adminCashReimbursements.failureReason', 'Failure reason')}:</strong> {failureReason(selected)}
                </Typography>
                {(selected.order?.failed_delivery?.notes || selected.notes) && (
                  <Typography variant="body2">
                    <strong>{t('adminCashReimbursements.agentNote', 'Agent note')}:</strong>{' '}
                    {selected.order?.failed_delivery?.notes || selected.notes}
                  </Typography>
                )}
                <Typography variant="body2">
                  <strong>{t('adminCashReimbursements.merchantCashPaidAt', 'Merchant paid in cash')}:</strong>{' '}
                  {date(selected.order?.merchant_cash_paid_at)}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {t('adminCashReimbursements.date', 'Requested')}: {date(selected.created_at)}
                  {selected.reviewed_at
                    ? ` · ${t('adminCashReimbursements.reviewedAt', 'Reviewed')}: ${date(selected.reviewed_at)}`
                    : ''}
                  {selected.reviewed_by_user
                    ? ` · ${[selected.reviewed_by_user.first_name, selected.reviewed_by_user.last_name].filter(Boolean).join(' ')}`
                    : ''}
                </Typography>
                {selected.rejection_reason && (
                  <Typography variant="body2">
                    <strong>{t('adminCashReimbursements.reason', 'Rejection reason')}:</strong> {selected.rejection_reason}
                  </Typography>
                )}
                {selected.status === 'pending' && !rejecting && (
                  <Alert severity="info">
                    {t(
                      'adminCashReimbursements.approveHint',
                      'Approve only if the agent paid the business in cash. The amount is credited to the agent wallet once.'
                    )}
                  </Alert>
                )}
                {rejecting && (
                  <TextField
                    label={t('adminCashReimbursements.reason', 'Rejection reason')}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    multiline
                    minRows={2}
                    inputProps={{ maxLength: 1000 }}
                    fullWidth
                  />
                )}
                {dialogError && <Alert severity="error">{dialogError}</Alert>}
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => (rejecting ? setRejecting(false) : setSelected(null))} disabled={busy}>
                {rejecting ? t('common.back', 'Back') : t('common.close', 'Close')}
              </Button>
              {!rejecting && selected.status === 'pending' && (
                <Button variant="contained" onClick={() => void run('approve')} disabled={busy}>
                  {t('adminCashReimbursements.approve', 'Approve and credit wallet')}
                </Button>
              )}
              {!rejecting && selected.status === 'pending' && (
                <Button color="error" onClick={() => setRejecting(true)} disabled={busy}>
                  {t('adminCashReimbursements.reject', 'Reject')}
                </Button>
              )}
              {rejecting && (
                <Button variant="contained" color="error" onClick={() => void run('reject')} disabled={busy}>
                  {t('adminCashReimbursements.confirmReject', 'Confirm rejection')}
                </Button>
              )}
            </DialogActions>
          </>
        )}
      </Dialog>
    </Container>
  );
};

export default AdminCashReimbursementsPage;
