import DownloadIcon from '@mui/icons-material/Download';
import { Box, Button, Card, CardContent, Divider, Stack, Typography } from '@mui/material';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderData } from '../../../hooks/useOrderById';
import { useApiClient } from '../../../hooks/useApiClient';
import { formatTaxRate, itemTaxLines } from '../../../utils/orderTaxLines';
import { MoneyDisplay } from '../shared';

export const hasBusinessEarnings = (order: OrderData): boolean =>
  Number(order.pricing_version) >= 2 && Number(order.merchant_items_subtotal) > 0;

type Props = { order: OrderData; onError?: (message: string) => void };

const Row: React.FC<{ label: string; amount: number; currency: string; indent?: boolean }> = ({
  label,
  amount,
  currency,
  indent,
}) => (
  <Stack direction="row" justifyContent="space-between" sx={{ pl: indent ? 2 : 0 }}>
    <Typography variant={indent ? 'body2' : 'body1'} color="text.secondary">
      {label}
    </Typography>
    <MoneyDisplay amount={amount} currency={currency} variant={indent ? 'body2' : 'body1'} />
  </Stack>
);

/** What the business earns on a net-pricing order, with the per-order statement PDF. */
export const BusinessEarningsCard: React.FC<Props> = ({ order, onError }) => {
  const { t, i18n } = useTranslation();
  const apiClient = useApiClient();
  const [loading, setLoading] = useState(false);
  const currency = order.currency || 'XAF';
  const itemCost = Number(order.merchant_items_subtotal ?? 0);
  const itemTax = Number(order.item_tax_amount ?? 0);
  const net = Number(order.business_net_total ?? itemCost + itemTax);
  const lines = itemTaxLines(order);
  const lang = i18n.language?.toLowerCase().startsWith('fr') ? 'fr' : 'en';

  const openStatement = useCallback(async () => {
    if (!apiClient) return;
    const win = window.open('', '_blank');
    setLoading(true);
    try {
      const { data } = await apiClient.post<{ uploadRecord?: { id?: string } }>(
        `/pdf/statements/${encodeURIComponent(order.id)}?lang=${lang}`
      );
      const uploadId = data.uploadRecord?.id;
      const view = uploadId
        ? await apiClient.get<{ presigned_url?: string }>(`/uploads/${uploadId}/view`)
        : null;
      const url = view?.data.presigned_url;
      if (!url) throw new Error('no statement url');
      if (win) win.location.href = url;
      else window.open(url, '_blank');
    } catch {
      win?.close();
      onError?.(t('orders.statement.error', 'Could not open the statement. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, [apiClient, lang, onError, order.id, t]);

  if (!hasBusinessEarnings(order)) return null;

  return (
    <Card variant="outlined" data-testid="business-earnings-card">
      <CardContent>
        <Typography variant="h6" fontWeight={700} sx={{ mb: 1 }}>
          {t('business.orderEarnings.title', 'Your earnings')}
        </Typography>
        <Divider sx={{ mb: 1.5 }} />
        <Stack spacing={0.75}>
          <Row
            label={t('business.orderEarnings.itemCost', 'Item cost (your price)')}
            amount={itemCost}
            currency={currency}
          />
          {order.items_tax_exempt ? (
            <Row
              label={t('business.orderEarnings.exempt', 'Item tax (your business is tax exempt)')}
              amount={0}
              currency={currency}
            />
          ) : itemTax > 0.005 ? (
            <>
              <Row label={t('business.orderEarnings.itemTax', 'Item tax')} amount={itemTax} currency={currency} />
              {lines.length > 1
                ? lines.map((line) => (
                    <Row
                      key={line.key}
                      indent
                      amount={line.amount}
                      currency={currency}
                      label={t('business.orderEarnings.taxOn', '{{tax}} ({{rate}}) on {{base}}', {
                        tax: t(`orders.taxLine.${line.key}`, line.key.toUpperCase()),
                        rate: formatTaxRate(line.rate, i18n.language),
                        base: itemCost.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + currency,
                      })}
                    />
                  ))
                : null}
            </>
          ) : null}
        </Stack>
        <Box
          sx={{
            mt: 2,
            p: 2,
            borderRadius: 2,
            bgcolor: 'rgba(10,79,181,0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
          }}
        >
          <Box>
            <Typography variant="subtitle1" fontWeight={700} sx={{ color: 'primary.main' }}>
              {t('business.orderEarnings.youEarn', 'You earn')}
            </Typography>
            <Typography variant="caption" sx={{ color: 'primary.main' }}>
              {t('business.orderEarnings.youEarnSub', 'Item cost + item tax')}
            </Typography>
          </Box>
          <MoneyDisplay amount={net} currency={currency} variant="h5" color="primary" />
        </Box>
        <Button
          fullWidth
          variant="outlined"
          startIcon={<DownloadIcon />}
          onClick={() => void openStatement()}
          disabled={loading}
          sx={{ mt: 2 }}
        >
          {t('orders.statement.download', 'Download statement')}
        </Button>
      </CardContent>
    </Card>
  );
};

export default BusinessEarningsCard;
