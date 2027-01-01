import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { useApiClient } from '../../../hooks/useApiClient';
import { formatCashAmount } from '../../../utils/cashAtDelivery';

interface AgentBalanceRow {
  agent_id: string;
  agent_name: string;
  agent_email: string | null;
  agent_phone: string | null;
  is_internal: boolean;
  currency: string;
  owed_balance: number;
  owed_limit: number;
  blocked: boolean;
  reimbursement_due: number;
  updated_at: string | null;
}

interface LedgerEntryRow {
  id: string;
  entry_type: string;
  amount: number;
  currency: string;
  reference: string | null;
  notes: string | null;
  created_at: string;
  order?: { id: string; order_number: string } | null;
}

export const AdminCashDeliveryPage: React.FC = () => {
  const apiClient = useApiClient();
  const [balances, setBalances] = useState<AgentBalanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AgentBalanceRow | null>(null);
  const [entries, setEntries] = useState<LedgerEntryRow[]>([]);
  const [actionMode, setActionMode] = useState<'remittance' | 'reimbursement'>('remittance');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadBalances = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get('/admin/cash-delivery/balances');
      setBalances(res.data?.balances ?? []);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load balances');
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    void loadBalances();
  }, [loadBalances]);

  const openAgentDialog = async (row: AgentBalanceRow, mode: 'remittance' | 'reimbursement') => {
    setSelected(row);
    setActionMode(mode);
    setAmount(
      mode === 'remittance'
        ? String(Math.max(0, row.owed_balance))
        : String(Math.max(0, row.reimbursement_due))
    );
    setReference('');
    setNotes('');
    try {
      const res = await apiClient.get(`/admin/cash-delivery/agents/${row.agent_id}/ledger`, {
        params: { currency: row.currency, limit: 30 },
      });
      setEntries(res.data?.entries ?? []);
    } catch {
      setEntries([]);
    }
  };

  const handleSubmit = async () => {
    if (!selected) return;
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const endpoint =
        actionMode === 'remittance'
          ? '/admin/cash-delivery/remittances'
          : '/admin/cash-delivery/reimbursements';
      await apiClient.post(endpoint, {
        agent_id: selected.agent_id,
        currency: selected.currency,
        amount: num,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setSelected(null);
      await loadBalances();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to record entry');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box sx={{ p: 3, maxWidth: 1100, mx: 'auto' }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h5" fontWeight={700}>
            Pay on delivery — Internal Agent Ledger
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Track pay-on-delivery orders collected in cash or by Mobile Money: Rendasua’s share owed by internal agents, off-platform remittances (partial allowed), and amounts Rendasua owes agents for Mobile Money orders and refused deliveries.
          </Typography>
        </Box>
        <Button variant="outlined" onClick={loadBalances} disabled={loading}>
          Refresh
        </Button>
      </Stack>

      {error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      ) : null}

      <Card variant="outlined">
        {loading ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <CircularProgress />
          </Box>
        ) : balances.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography color="text.secondary">
              No Pay on delivery balances recorded yet.
            </Typography>
          </Box>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Agent</TableCell>
                <TableCell>Currency</TableCell>
                <TableCell align="right">Owed Balance</TableCell>
                <TableCell align="right">Limit</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {balances.map((row) => (
                <TableRow key={`${row.agent_id}-${row.currency}`}>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600}>
                      {row.agent_name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {row.agent_email || row.agent_phone || row.agent_id}
                    </Typography>
                  </TableCell>
                  <TableCell>{row.currency}</TableCell>
                  <TableCell align="right">
                    <Typography
                      variant="body2"
                      fontWeight={700}
                      color={row.owed_balance < 0 ? 'success.main' : 'text.primary'}
                    >
                      {formatCashAmount(row.owed_balance, row.currency, false)}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    {formatCashAmount(row.owed_limit, row.currency, false)}
                  </TableCell>
                  <TableCell>
                    {row.blocked ? (
                      <Chip label="Blocked (at limit)" color="error" size="small" />
                    ) : row.reimbursement_due > 0 ? (
                      <Chip label="Reimbursement due" color="info" size="small" />
                    ) : (
                      <Chip label="Active" color="success" size="small" />
                    )}
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={1} justifyContent="flex-end">
                      <Button
                        size="small"
                        variant="contained"
                        onClick={() => openAgentDialog(row, 'remittance')}
                      >
                        Record received
                      </Button>
                      {row.reimbursement_due > 0 ? (
                        <Button
                          size="small"
                          variant="outlined"
                          onClick={() => openAgentDialog(row, 'reimbursement')}
                        >
                          Record reimbursed
                        </Button>
                      ) : null}
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Dialog open={Boolean(selected)} onClose={() => setSelected(null)} maxWidth="sm" fullWidth>
        <DialogTitle>
          {actionMode === 'remittance'
            ? `Record Cash Received — ${selected?.agent_name}`
            : `Record Refusal Reimbursement Paid — ${selected?.agent_name}`}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label={`Amount (${selected?.currency ?? 'XAF'})`}
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              fullWidth
            />
            <TextField
              label="Reference (transfer / receipt ID)"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              fullWidth
            />
            <TextField
              label="Notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              multiline
              rows={2}
              fullWidth
            />

            {entries.length > 0 ? (
              <Box>
                <Typography variant="subtitle2" sx={{ mb: 1 }}>
                  Recent Ledger Entries
                </Typography>
                <Table size="small">
                  <TableBody>
                    {entries.slice(0, 8).map((e) => (
                      <TableRow key={e.id}>
                        <TableCell>{e.order?.order_number ? `#${e.order.order_number}` : e.entry_type}</TableCell>
                        <TableCell align="right">
                          {e.amount > 0 ? '+' : ''}
                          {formatCashAmount(e.amount, e.currency, false)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelected(null)} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="contained" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Saving...' : 'Confirm'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default AdminCashDeliveryPage;
