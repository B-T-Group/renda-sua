import { PaymentsOutlined } from '@mui/icons-material';
import { Box, Card, Chip, Stack, Typography } from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../hooks/useApiClient';
import { formatCashAmount } from '../../utils/cashAtDelivery';

export const AgentCashLedgerPanel: React.FC = () => {
  const { i18n } = useTranslation();
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');
  const apiClient = useApiClient();
  const [data, setData] = useState<{
    is_internal: boolean;
    balances: Array<{
      currency: string;
      owed_balance: number;
      owed_limit: number;
      blocked: boolean;
      reimbursement_due: number;
    }>;
  } | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/agents/me/cash-ledger', { params: { limit: 10 } })
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch(() => {
        if (!cancelled) setBalances([]);
      });
    return () => {
      active = false;
    };
  }, [apiClient]);

  if (!data?.is_internal) return null;

  return (
    <Card variant="outlined" sx={{ p: 2, mb: 2, borderColor: 'primary.light' }}>
      <Stack spacing={1}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <PaymentsOutlined color="primary" />
          <Typography variant="subtitle1" fontWeight={700}>
            {isFr ? 'Solde espèces à reverser à Rendasua' : 'Cash owed to Rendasua'}
          </Typography>
        </Box>
        {data.balances.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {isFr ? 'Aucun solde espèces en cours.' : 'No outstanding Cash at Delivery balance.'}
          </Typography>
        ) : (
          data.balances.map((b) => (
            <Box
              key={b.currency}
              sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
            >
              <Box>
                <Typography variant="h6" fontWeight={700}>
                  {b.owed_balance < 0
                    ? isFr
                      ? `Rendasua vous doit ${formatCashAmount(b.reimbursement_due, b.currency, true)}`
                      : `Rendasua owes you ${formatCashAmount(b.reimbursement_due, b.currency, false)}`
                    : formatCashAmount(b.owed_balance, b.currency, isFr)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {isFr
                    ? `Plafond\u00A0: ${formatCashAmount(b.owed_limit, b.currency, true)}`
                    : `Limit: ${formatCashAmount(b.owed_limit, b.currency, false)}`}
                </Typography>
              </Box>
              {b.blocked ? (
                <Chip
                  label={isFr ? 'Plafond atteint' : 'Limit reached'}
                  color="error"
                  size="small"
                />
              ) : null}
            </Box>
          ))
        )}
      </Stack>
    </Card>
  );
};
