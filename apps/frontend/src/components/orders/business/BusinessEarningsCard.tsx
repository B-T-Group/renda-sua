import DownloadIcon from '@mui/icons-material/Download';
import { Box, Button, Card, CardContent, Divider, Stack, Typography } from '@mui/material';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderData } from '../../../hooks/useOrderById';
import { useApiClient } from '../../../hooks/useApiClient';
import {
  COMMISSION_PRICING_MODE_INCLUDED,
  normalizeCommissionPricingMode,
  roundToCurrencyMinor,
} from '../../../utils/buyerPrice';
import { formatTaxRate, itemTaxLines } from '../../../utils/orderTaxLines';
import { formatMoney } from '../../../utils/money';
import { MoneyDisplay } from '../shared';

export const hasBusinessEarnings = (order: OrderData): boolean =>
  Number(order.pricing_version) >= 2 && Number(order.merchant_items_subtotal) > 0;

type Props = { order: OrderData; onError?: (message: string) => void };

const Row: React.FC<{
  label: string;
  amount: number;
  currency: string;
  indent?: boolean;
  prefix?: string;
}> = ({ label, amount, currency, indent, prefix }) => (
  <Stack direction="row" justifyContent="space-between" sx={{ pl: indent ? 2 : 0 }}>
    <Typography variant={indent ? 'body2' : 'body1'} color="text.secondary">
      {label}
    </Typography>
    <Stack direction="row" alignItems="baseline" spacing={0.25}>
      {prefix ? (
        <Typography variant={indent ? 'body2' : 'body1'} component="span">
          {prefix}
        </Typography>
      ) : null}
      <MoneyDisplay amount={amount} currency={currency} variant={indent ? 'body2' : 'body1'} />
    </Stack>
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

  // Always honor the order's snapshotted commission_pricing_mode, never the location's current mode.
  const isIncludedMode =
    normalizeCommissionPricingMode(order.commission_pricing_mode) ===
    COMMISSION_PRICING_MODE_INCLUDED;
  const rawCommission =
    order.commission_amount != null
      ? Math.max(0, Number(order.commission_amount))
      : order.subtotal != null
        ? Math.max(0, roundToCurrencyMinor(Number(order.subtotal) - itemCost, currency))
        : 0;
  const listedSubtotal = roundToCurrencyMinor(itemCost + rawCommission, currency);
  const commissionPct =
    order.commission_rate_bps != null && Number.isFinite(Number(order.commission_rate_bps))
      ? Number(order.commission_rate_bps) / 100
      : null;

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
          {isIncludedMode ? (
            <>
              <Row
                label={t('business.orderEarnings.listedSubtotal', 'Listed subtotal')}
                amount={listedSubtotal}
                currency={currency}
              />
              <Row
                label={
                  commissionPct != null
                    ? t('business.orderEarnings.rendasuaCommissionPct', 'Rendasua commission ({{pct}}%)', {
                        pct: commissionPct,
                      })
                    : t('business.orderEarnings.rendasuaCommission', 'Rendasua commission')
                }
                amount={rawCommission}
                currency={currency}
                prefix={rawCommission > 0 ? '−' : undefined}
              />
            </>
          ) : (
            <Row
              label={t('business.orderEarnings.itemCost', 'Item cost (your price)')}
              amount={itemCost}
              currency={currency}
            />
          )}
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
                        base: formatMoney(itemCost, currency, i18n.language),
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
            bgcolor: isIncludedMode ? 'rgba(22, 163, 74, 0.08)' : 'rgba(10,79,181,0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
          }}
        >
          <Box>
            <Typography
              variant="subtitle1"
              fontWeight={700}
              sx={{ color: isIncludedMode ? 'success.dark' : 'primary.main' }}
            >
              {isIncludedMode
                ? t('business.orderEarnings.yourPayout', 'Your payout')
                : t('business.orderEarnings.youEarn', 'You earn')}
            </Typography>
            {!isIncludedMode ? (
              <Typography variant="caption" sx={{ color: 'primary.main' }}>
                {t('business.orderEarnings.youEarnSub', 'Item cost + item tax')}
              </Typography>
            ) : null}
          </Box>
          <MoneyDisplay
            amount={net}
            currency={currency}
            variant="h5"
            color={isIncludedMode ? 'success' : 'primary'}
          />
        </Box>
        {isIncludedMode ? (
          <Typography
            variant="caption"
            color="text.secondary"
            data-testid="business-earnings-included-note"
            sx={{ display: 'block', mt: 1 }}
          >
            {t(
              'business.orderEarnings.commissionIncludedNote',
              'Commission included in the listed price.'
            )}
          </Typography>
        ) : null}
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
