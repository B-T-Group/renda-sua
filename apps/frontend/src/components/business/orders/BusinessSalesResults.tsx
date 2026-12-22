import { ChevronRight, ImageOutlined, ReceiptLongOutlined } from '@mui/icons-material';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardActionArea,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type {
  BusinessOrderSalesResponse,
  SalesOrder,
  SalesView,
} from '../../../utils/businessOrderSales';
import { formatMoney } from '../../../utils/money';
import { StatusBadge } from '../../orders/shared';

const FALLBACK_CURRENCY = 'XAF';

function money(amount: number, currency: string | null | undefined, fallback: string | null) {
  return formatMoney(amount, currency || fallback || FALLBACK_CURRENCY);
}

function SummaryCell({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <Box sx={{ flex: '1 1 120px', minWidth: 0 }} data-testid={testId}>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      <Typography variant="h6" fontWeight={700} sx={{ fontSize: { xs: 16, sm: 20 } }}>
        {value}
      </Typography>
    </Box>
  );
}

/** Compact period totals: orders, items sold, the business's own revenue (+ item tax when any). */
export const BusinessSalesSummaryStrip: React.FC<{
  data: BusinessOrderSalesResponse;
}> = ({ data }) => {
  const { t } = useTranslation();
  const s = data.summary;
  return (
    <Paper
      variant="outlined"
      data-testid="business-sales-summary"
      sx={{ p: 1.5, mb: 2, borderRadius: 2 }}
    >
      <Stack direction="row" spacing={1.5} useFlexGap flexWrap="wrap">
        <SummaryCell
          testId="business-sales-summary-orders"
          label={t('business.sales.summary.orders', 'Orders')}
          value={String(s.orderCount)}
        />
        <SummaryCell
          testId="business-sales-summary-items"
          label={t('business.sales.summary.itemsSold', 'Items sold')}
          value={String(s.totalItemsSold)}
        />
        <SummaryCell
          testId="business-sales-summary-revenue"
          label={t('business.sales.summary.revenue', 'Your sales')}
          value={money(s.merchantRevenue, data.currency, null)}
        />
        {s.itemTaxTotal > 0 ? (
          <SummaryCell
            testId="business-sales-summary-tax"
            label={t('business.sales.summary.itemTax', 'Item tax')}
            value={money(s.itemTaxTotal, data.currency, null)}
          />
        ) : null}
      </Stack>
    </Paper>
  );
};

function itemLine(order: SalesOrder): string {
  return order.items
    .map((i) => {
      const name = [i.itemName, i.variantName].filter(Boolean).join(' · ');
      return i.quantity > 1 ? name + ' ×' + i.quantity : name;
    })
    .filter(Boolean)
    .join(', ');
}

const SalesOrderRow: React.FC<{
  order: SalesOrder;
  fallbackCurrency: string | null;
  detailBasePath: string;
  timezone?: string;
}> = ({ order, fallbackCurrency, detailBasePath, timezone }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const when = (() => {
    const d = new Date(order.createdAt);
    if (Number.isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(i18n.language, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        ...(timezone ? { timeZone: timezone } : {}),
      }).format(d);
    } catch {
      return d.toLocaleString();
    }
  })();
  const service = order.eatIn
    ? [t('business.sales.order.eatIn', 'Eat-in'), order.tableLabel].filter(Boolean).join(' · ')
    : order.isCookedFoodPickup
      ? t('business.sales.order.pickup', 'Pickup')
      : null;
  return (
    <Card variant="outlined" sx={{ borderRadius: 2 }} data-testid="business-sales-order">
      <CardActionArea
        onClick={() => navigate(detailBasePath + '/' + order.id)}
        sx={{ p: 1.5 }}
        aria-label={t('orders.viewDetails', 'View details')}
      >
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
              <Typography variant="subtitle1" fontWeight={800}>
                #{order.orderNumber ?? ''}
              </Typography>
              {order.currentStatus ? <StatusBadge status={order.currentStatus} size="small" /> : null}
            </Stack>
            <Typography variant="body2" color="text.secondary">
              {[when, order.clientName, service, order.businessLocationName]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
            {order.items.length ? (
              <Typography variant="body2" sx={{ mt: 0.5 }} noWrap>
                {itemLine(order)}
              </Typography>
            ) : null}
          </Box>
          <Box sx={{ textAlign: 'right', flexShrink: 0 }} data-testid="business-sales-order-money">
            <Typography variant="subtitle1" fontWeight={700}>
              {money(order.merchantAmount, order.currency, fallbackCurrency)}
            </Typography>
            {order.itemTaxAmount > 0 ? (
              <Typography variant="caption" color="text.secondary" component="div">
                {t('business.sales.order.itemTax', 'Item tax')}{' '}
                {money(order.itemTaxAmount, order.currency, fallbackCurrency)}
              </Typography>
            ) : null}
          </Box>
          <ChevronRight color="action" />
        </Stack>
      </CardActionArea>
    </Card>
  );
};

const Thumb: React.FC<{ url: string | null; alt: string }> = ({ url, alt }) => (
  <Avatar variant="rounded" src={url ?? undefined} alt={alt} sx={{ width: 44, height: 44 }}>
    <ImageOutlined fontSize="small" />
  </Avatar>
);

const EmptyState: React.FC<{ message: string }> = ({ message }) => (
  <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderRadius: 2 }} data-testid="business-sales-empty">
    <ReceiptLongOutlined color="disabled" sx={{ fontSize: 40, mb: 1 }} />
    <Typography color="text.secondary">{message}</Typography>
  </Paper>
);

/** Period results for the Orders or By item view. */
export const BusinessSalesResults: React.FC<{
  view: SalesView;
  data: BusinessOrderSalesResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  detailBasePath?: string;
}> = ({ view, data, loading, error, onRetry, detailBasePath = '/orders' }) => {
  const { t } = useTranslation();

  if (error) {
    return (
      <Alert
        severity="error"
        sx={{ mb: 2 }}
        action={
          <Button color="inherit" size="small" onClick={onRetry}>
            {t('common.retry', 'Retry')}
          </Button>
        }
      >
        {error}
      </Alert>
    );
  }

  if (loading || !data) {
    return (
      <Stack spacing={1.5} data-testid="business-sales-loading" aria-busy="true">
        <Skeleton variant="rounded" height={72} />
        <Skeleton variant="rounded" height={88} />
        <Skeleton variant="rounded" height={88} />
      </Stack>
    );
  }

  return (
    <>
      <BusinessSalesSummaryStrip data={data} />
      {view === 'orders' ? (
        data.orders.length === 0 ? (
          <EmptyState message={t('business.sales.empty.orders', 'No orders in this period.')} />
        ) : (
          <Stack spacing={1.5} data-testid="business-sales-orders">
            {data.orders.map((order) => (
              <SalesOrderRow
                key={order.id}
                order={order}
                fallbackCurrency={data.currency}
                detailBasePath={detailBasePath}
                timezone={data.timezone}
              />
            ))}
          </Stack>
        )
      ) : data.items.length === 0 ? (
        <EmptyState message={t('business.sales.empty.items', 'No items sold in this period.')} />
      ) : (
        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
          <Table size="small" data-testid="business-sales-items">
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: 40 }}>#</TableCell>
                <TableCell>{t('business.sales.items.item', 'Item')}</TableCell>
                <TableCell align="right">{t('business.sales.items.quantitySold', 'Sold')}</TableCell>
                <TableCell align="right" sx={{ display: { xs: 'none', sm: 'table-cell' } }}>
                  {t('business.sales.items.orderCount', 'Orders')}
                </TableCell>
                <TableCell align="right">{t('business.sales.items.revenue', 'Your sales')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.items.map((item, index) => (
                <TableRow key={(item.itemId ?? item.itemName) + '|' + (item.itemVariantId ?? '') + '|' + index}>
                  <TableCell>{index + 1}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Thumb url={item.thumbnailUrl} alt={item.itemName} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={600}>
                          {item.itemName}
                        </Typography>
                        {item.variantName ? (
                          <Typography variant="caption" color="text.secondary">
                            {item.variantName}
                          </Typography>
                        ) : null}
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          component="div"
                          sx={{ display: { xs: 'block', sm: 'none' } }}
                        >
                          {t('business.sales.items.inOrders', 'In {{count}} orders', { count: item.orderCount })}
                        </Typography>
                      </Box>
                    </Stack>
                  </TableCell>
                  <TableCell align="right">{item.quantitySold}</TableCell>
                  <TableCell align="right" sx={{ display: { xs: 'none', sm: 'table-cell' } }}>
                    {item.orderCount}
                  </TableCell>
                  <TableCell align="right">
                    {money(item.merchantRevenue, item.currency, data.currency)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </>
  );
};

export default BusinessSalesResults;
