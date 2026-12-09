import {
  Box,
  Card,
  CardActionArea,
  CardContent,
  Stack,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { OrderData } from '../../../hooks/useOrderById';
import OrderRatingCtas from '../../common/OrderRatingCtas';
import { buildClientOrderViewModel } from '../model/buildClientOrderViewModel';
import { useOrderViewModelContext } from '../model/useOrderViewModelContext';
import {
  MoneyDisplay,
  StatusBadge,
} from '../shared';
import ClientOrderActions from './ClientOrderActions';
import { ClientArrivalControl } from '../OrderArrivalSection';

export interface ClientOrderCardProps {
  order: OrderData | Record<string, unknown>;
  onActionComplete?: () => void;
}

function itemSummaryFromOrder(
  order: OrderData | Record<string, unknown>,
  moreLabel: (count: number) => string
): string {
  const lines = (order as OrderData).order_items ?? [];
  if (!lines.length) return '';
  const first = lines[0] as { item_name?: string; item?: { name?: string }; variant_name?: string };
  const name = (first.item?.name ?? first.item_name ?? '').trim();
  const variant = first.variant_name?.trim();
  const label = variant ? `${name} · ${variant}` : name;
  if (!label) return '';
  const extra = lines.length - 1;
  return extra > 0 ? `${label} · ${moreLabel(extra)}` : label;
}

function heroImageFromOrder(order: OrderData | Record<string, unknown>): string | null {
  const lines = (order as OrderData).order_items ?? [];
  for (const line of lines) {
    const imgs = line.item?.item_images;
    const url = imgs?.[0]?.image_url?.trim();
    if (url) return url;
  }
  return null;
}

export const ClientOrderCard: React.FC<ClientOrderCardProps> = ({
  order,
  onActionComplete,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const ctx = useOrderViewModelContext();
  const vm = useMemo(
    () => buildClientOrderViewModel(order as never, ctx),
    [order, ctx]
  );
  const itemSummary = useMemo(
    () =>
      itemSummaryFromOrder(order, (count) =>
        t('orders.itemSummaryMore', '+{{count}} more', { count })
      ),
    [order, t]
  );
  const heroImage = useMemo(() => heroImageFromOrder(order), [order]);
  const openDetail = () => navigate(`/orders/${vm.orderId}`);
  // "I'm here" shows at once; the list copy catches up on the next refresh.
  const [arrivedOverride, setArrivedOverride] = useState<{ at: string | null } | null>(null);
  const listArrivedAt = (order as OrderData).client_arrived_at ?? null;
  useEffect(() => setArrivedOverride(null), [listArrivedAt]);
  const arrivalOrder = useMemo(
    () => ({
      ...(order as OrderData),
      ...(arrivedOverride ? { client_arrived_at: arrivedOverride.at } : {}),
    }),
    [order, arrivedOverride]
  );

  return (
    <Card
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderLeft: 4,
        borderColor: 'primary.main',
      }}
    >
      <CardActionArea
        onClick={openDetail}
        sx={{ flex: 1, alignItems: 'stretch' }}
        aria-label={`${vm.businessName || t('orders.storeFallback', 'Store')} #${vm.orderNumber}`}
      >
        <CardContent sx={{ flex: 1 }}>
          <Stack spacing={1.5}>
            <Stack direction="row" spacing={1.5} alignItems="flex-start">
              <Box
                sx={{
                  width: 56,
                  height: 56,
                  borderRadius: 1,
                  bgcolor: 'action.hover',
                  overflow: 'hidden',
                  flexShrink: 0,
                  backgroundImage: heroImage ? `url(${heroImage})` : undefined,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography variant="subtitle1" fontWeight={800} noWrap>
                  {vm.businessName || t('orders.storeFallback', 'Store')}
                </Typography>
                {itemSummary ? (
                  <Typography variant="body2" color="text.secondary" noWrap>
                    {itemSummary}
                  </Typography>
                ) : null}
                <Typography variant="caption" color="text.secondary">
                  #{vm.orderNumber}
                </Typography>
              </Box>
              <StatusBadge status={vm.status} label={vm.statusMessage} />
            </Stack>

            <Typography variant="body1" fontWeight={700}>
              {vm.heroTitle}
            </Typography>

            {vm.etaText ? (
              <Typography variant="body2" color="primary.main" fontWeight={600}>
                {vm.etaText}
              </Typography>
            ) : null}

            {vm.nextStepMessage ? (
              <Typography variant="body2" color="text.secondary">
                {t('orders.client.nextStep', 'What happens next')}:{' '}
                {vm.nextStepMessage}
              </Typography>
            ) : null}

            <Stack direction="row" justifyContent="flex-end" alignItems="center">
              <MoneyDisplay
                amount={vm.summary.total}
                currency={vm.summary.currency}
                variant="body1"
              />
            </Stack>
          </Stack>
        </CardContent>
      </CardActionArea>

      <Box
        sx={{ px: 2, pb: 2 }}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <Stack spacing={1}>
          <ClientArrivalControl
            order={arrivalOrder}
            onPatch={(patch) => setArrivedOverride({ at: patch.client_arrived_at })}
            onStale={onActionComplete}
          />
          <OrderRatingCtas orderId={vm.orderId} orderStatus={vm.status} />
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <ClientOrderActions
              order={order as OrderData}
              onActionComplete={onActionComplete}
              deliveryPinFullWidth
              onShowNotification={(message, severity) =>
                enqueueSnackbar(message, { variant: severity })
              }
            />
          </Stack>
        </Stack>
      </Box>
    </Card>
  );
};

export default ClientOrderCard;
