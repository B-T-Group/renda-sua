import { AccountBalanceWalletOutlined } from '@mui/icons-material';
import { Box, Card, Chip, Stack, Typography } from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../hooks/useApiClient';
import { formatCashAmount } from '../../utils/cashAtDelivery';

export type AgentCashReimbursementStatus = 'pending' | 'approved' | 'rejected';

export interface AgentCashReimbursement {
  id: string;
  order_id: string;
  order_number?: string | null;
  amount: number;
  currency: string;
  status: AgentCashReimbursementStatus;
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
}

function useStatusLabel() {
  const { t } = useTranslation();
  return (status: AgentCashReimbursementStatus) =>
    status === 'approved'
      ? t('agentCashReimbursements.status.approved', 'Approved, credited to your wallet')
      : status === 'rejected'
        ? t('agentCashReimbursements.status.rejected', 'Rejected')
        : t('agentCashReimbursements.status.pending', 'Pending review by Rendasua');
}

const chipColor = (s: AgentCashReimbursementStatus): 'warning' | 'success' | 'error' =>
  s === 'approved' ? 'success' : s === 'rejected' ? 'error' : 'warning';

/** Status of the agent's cash refund for one failed pay-on-delivery order. */
export const AgentCashReimbursementStatusCard: React.FC<{
  orderId: string;
  enabled: boolean;
  refreshKey?: unknown;
}> = ({ orderId, enabled, refreshKey }) => {
  const { t, i18n } = useTranslation();
  const apiClient = useApiClient();
  const isFr = !!i18n.language?.startsWith('fr');
  const label = useStatusLabel();
  const [row, setRow] = useState<AgentCashReimbursement | null>(null);

  useEffect(() => {
    if (!enabled || !apiClient) {
      setRow(null);
      return;
    }
    let active = true;
    apiClient
      .get(`/agent/cash-reimbursements/order/${orderId}`)
      .then((res) => {
        if (active) setRow((res.data?.data as AgentCashReimbursement | null) ?? null);
      })
      .catch(() => {
        if (active) setRow(null);
      });
    return () => {
      active = false;
    };
  }, [apiClient, orderId, enabled, refreshKey]);

  if (!row) return null;
  return (
    <Card variant="outlined" sx={{ p: 2, mb: 2 }} data-testid="agent-cash-reimbursement-status">
      <Stack direction="row" spacing={1} alignItems="center">
        <AccountBalanceWalletOutlined fontSize="small" color="primary" />
        <Typography fontWeight={600}>
          {t('agentCashReimbursements.orderTitle', 'Cash refund of {{amount}}', {
            amount: formatCashAmount(row.amount, row.currency, isFr),
          })}
        </Typography>
        <Chip size="small" color={chipColor(row.status)} label={label(row.status)} />
      </Stack>
      {row.status === 'rejected' && row.rejection_reason ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {t('agentDeliveryProblem.rejectionReason', 'Reason: {{reason}}', { reason: row.rejection_reason })}
        </Typography>
      ) : null}
    </Card>
  );
};

/** The agent's cash refunds and their review status, shown with the cash ledger. */
export const AgentCashReimbursementsList: React.FC = () => {
  const { t, i18n } = useTranslation();
  const apiClient = useApiClient();
  const isFr = !!i18n.language?.startsWith('fr');
  const label = useStatusLabel();
  const [rows, setRows] = useState<AgentCashReimbursement[]>([]);

  useEffect(() => {
    if (!apiClient) return;
    let active = true;
    apiClient
      .get('/agent/cash-reimbursements')
      .then((res) => {
        if (active) setRows((res.data?.data as AgentCashReimbursement[]) ?? []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiClient]);

  if (rows.length === 0) return null;
  return (
    <Card variant="outlined" sx={{ p: 2, mt: 2 }} data-testid="agent-cash-reimbursements-list">
      <Typography fontWeight={600} gutterBottom>
        {t('agentCashReimbursements.listTitle', 'Cash refunds for failed deliveries')}
      </Typography>
      <Stack spacing={1}>
        {rows.slice(0, 10).map((row) => (
          <Box key={row.id}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
              <Typography variant="body2">
                {row.order_number ? `#${row.order_number} · ` : ''}
                {formatCashAmount(row.amount, row.currency, isFr)}
              </Typography>
              <Chip size="small" color={chipColor(row.status)} label={label(row.status)} />
            </Stack>
            {row.status === 'rejected' && row.rejection_reason ? (
              <Typography variant="caption" color="text.secondary">
                {t('agentDeliveryProblem.rejectionReason', 'Reason: {{reason}}', { reason: row.rejection_reason })}
              </Typography>
            ) : null}
          </Box>
        ))}
      </Stack>
    </Card>
  );
};
