import {
  LocalShipping,
  TableRestaurant,
  Payment,
  ShoppingBag,
} from '@mui/icons-material';
import {
  Avatar,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { Order } from '../../hooks/useOrders';
import {
  ORDER_PRIMARY_ACTION_LABEL,
  orderToPhaseInput,
  resolveOrderPhase,
  type OrderPrimaryActionId,
} from '../../utils/orderPhase';
import { swiftRadius } from '../../theme/themeUtils';
import { clientTableLabel, tableCore } from '../../utils/orderTable';
import { brandTokens } from '../../theme/brandTokens';

const TRACK_STATUSES = new Set(['picked_up', 'in_transit', 'out_for_delivery']);

function ctaFor(order: Order, action: OrderPrimaryActionId): {
  key: string;
  defaultValue: string;
  icon: React.ReactElement;
  /** Payment steps carry the purchase accent; everything else stays blue. */
  color: 'primary' | 'cta';
} {
  if (action === 'pay' && order.payment_timing === 'pay_at_pickup') {
    return {
      key: 'orders.payAtPickup.cta',
      defaultValue: 'Pay now',
      icon: <Payment />,
      color: 'cta',
    };
  }
  // Cash at Pickup: the store completes the order, so the card just opens the order.
  if (action === 'complete' && order.payment_method === 'cash_at_pickup') {
    return {
      key: 'client.home.liveOrders.ctaView',
      defaultValue: 'View order',
      icon: <ShoppingBag />,
      color: 'primary',
    };
  }
  if (action !== 'none' && ORDER_PRIMARY_ACTION_LABEL[action]?.[1]) {
    // Delivery PIN removed: a legacy send_pin action just opens the order.
    const [key, defaultValue] =
      action === 'send_pin'
        ? ['client.home.liveOrders.ctaView', 'View order']
        : ORDER_PRIMARY_ACTION_LABEL[action];
    const icon = action === 'pay' ? <Payment /> : <ShoppingBag />;
    return { key, defaultValue, icon, color: action === 'pay' ? 'cta' : 'primary' };
  }
  if (TRACK_STATUSES.has(order.current_status || '')) {
    return {
      key: 'client.home.liveOrders.ctaTrack',
      defaultValue: 'Track order',
      icon: <LocalShipping />,
      color: 'primary',
    };
  }
  return {
    key: 'client.home.liveOrders.ctaView',
    defaultValue: 'View order',
    icon: <ShoppingBag />,
    color: 'primary',
  };
}

function orderIdentity(order: Order, moreLabel: (count: number) => string) {
  const businessName = order.business_location?.name?.trim() || '';
  const lines = order.order_items ?? [];
  const first = lines[0];
  const name = (first?.item?.name ?? first?.item_name ?? '').trim();
  const extra = Math.max(0, lines.length - 1);
  const itemSummary = name
    ? extra > 0
      ? `${name} · ${moreLabel(extra)}`
      : name
    : '';
  const heroImage = lines
    .map((line) => line.item?.item_images?.[0]?.image_url?.trim())
    .find(Boolean) ?? null;
  return { businessName, itemSummary, heroImage };
}

export interface ClientHomeOrdersStripProps {
  orders: Order[];
  totalActive: number;
  onTrackOrder?: (order: Order) => void;
}

const ClientHomeOrdersStrip: React.FC<ClientHomeOrdersStripProps> = ({
  orders,
  totalActive,
  onTrackOrder,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  if (orders.length === 0) return null;

  return (
    <Box sx={{ mt: 1.5 }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
          {t('client.home.liveOrders.title', 'In progress')}
        </Typography>
        <Chip size="small" color="primary" label={totalActive} />
      </Stack>
      <Stack spacing={1.25}>
        {orders.map((order) => {
          const phase = resolveOrderPhase(orderToPhaseInput(order), 'client');
          const cta = ctaFor(order, phase.primaryActionId);
          const title = t(phase.labelKey, phase.phase);
          const subtitle = phase.nextStepKey
            ? t(phase.nextStepKey, '')
            : t('client.home.liveOrders.openDetail', 'Open the order for details.');
          const isTrack =
            phase.primaryActionId === 'none' &&
            TRACK_STATUSES.has(order.current_status || '');
          const table = clientTableLabel(order);
          const identity = orderIdentity(order, (count) =>
            t('orders.itemSummaryMore', '+{{count}} more', { count })
          );

          return (
            <Card
              key={order.id}
              variant="outlined"
              sx={{
                borderRadius: swiftRadius.card,
                bgcolor: (theme) =>
                  alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.12 : 0.06),
                borderColor: (theme) => alpha(theme.palette.primary.main, 0.35),
              }}
            >
              <CardContent sx={{ pb: 1 }}>
                <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ mb: 1 }}>
                  <Avatar
                    variant="rounded"
                    src={identity.heroImage ?? undefined}
                    sx={{ width: 48, height: 48 }}
                  >
                    <ShoppingBag fontSize="small" />
                  </Avatar>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    {identity.businessName ? (
                      <Typography variant="subtitle2" fontWeight={800} noWrap>
                        {identity.businessName}
                      </Typography>
                    ) : null}
                    {identity.itemSummary ? (
                      <Typography variant="body2" color="text.secondary" noWrap>
                        {identity.itemSummary}
                      </Typography>
                    ) : null}
                    <Typography variant="caption" color="text.secondary">
                      #{order.order_number}
                    </Typography>
                  </Box>
                  <Chip size="small" label={title} color="primary" variant="outlined" />
                </Stack>
                {subtitle ? (
                  <Typography variant="body2" color="text.secondary">
                    {subtitle}
                  </Typography>
                ) : null}
                {table ? (
                  <Box sx={{ mt: 1 }}>
                    <Chip
                      size="small"
                      icon={<TableRestaurant />}
                      label={t('orders.eatInTable.tableName', 'Table {{table}}', { table: tableCore(table) })}
                      variant="outlined"
                      data-testid="home-order-table-chip"
                      sx={{
                        bgcolor: brandTokens.accent.tint,
                        borderColor: brandTokens.accent.main,
                        color: brandTokens.accent.text,
                        fontWeight: 700,
                        '& .MuiChip-icon': { color: brandTokens.accent.text },
                      }}
                    />
                  </Box>
                ) : null}
              </CardContent>
              <CardActions sx={{ px: 2, pb: 1.5, pt: 0 }}>
                <Button
                  fullWidth
                  variant="contained"
                  color={cta.color}
                  startIcon={cta.icon}
                  onClick={() => {
                    if (isTrack && onTrackOrder) {
                      onTrackOrder(order);
                      return;
                    }
                    navigate(`/orders/${order.id}`);
                  }}
                  sx={{ fontWeight: 800 }}
                >
                  {t(cta.key, cta.defaultValue)}
                </Button>
              </CardActions>
            </Card>
          );
        })}
      </Stack>
      {totalActive > orders.length ? (
        <Button
          sx={{ mt: 1, fontWeight: 700 }}
          onClick={() => navigate('/orders')}
        >
          {t('client.home.liveOrders.seeAll', 'View all {{count}} orders', {
            count: totalActive,
          })}
        </Button>
      ) : null}
    </Box>
  );
};

export default ClientHomeOrdersStrip;
