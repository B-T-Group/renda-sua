import { CheckCircle, WavingHand } from '@mui/icons-material';
import { Alert, Box, Button, Chip, CircularProgress, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useOrderArrival } from '../../hooks/useOrderArrival';
import { brandTokens } from '../../theme/brandTokens';
import {
  arrivedTimeLabel,
  canSignalArrival,
  hasArrived,
  type OrderArrivedLike,
} from '../../utils/orderArrived';
import { clientTableLabel, tableCore } from '../../utils/orderTable';

type ArrivalOrder = OrderArrivedLike & {
  id: string;
  table_label?: string | null;
  client?: { user?: { first_name?: string | null } | null } | null;
};

type Patch = { client_arrived_at: string | null };

/**
 * Eat-in "I'm here" for the customer: one button, then "You're checked in"
 * with a small Undo. Renders nothing when check-in does not apply.
 */
export function ClientArrivalControl({
  order,
  onPatch,
  onStale,
  secondary = false,
}: {
  order: ArrivalOrder;
  onPatch: (patch: Patch) => void;
  onStale?: () => void;
  /** Outlined button, when another primary action sits right next to it. */
  secondary?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { pending, error, arrive, undo } = useOrderArrival(order.id, order.client_arrived_at, {
    onPatch,
    onStale,
  });
  const arrived = hasArrived(order);
  if (!arrived && !canSignalArrival(order)) return null;

  const errorAlert = error ? (
    <Alert data-testid="arrival-error" severity="error" sx={{ mt: 1 }}>
      {error}
    </Alert>
  ) : null;

  if (!arrived) {
    return (
      <Box data-testid="arrival-control" sx={{ mb: 2 }}>
        <Button
          data-testid="arrival-button"
          fullWidth
          size="large"
          variant={secondary ? 'outlined' : 'contained'}
          startIcon={
            pending === 'arrive' ? <CircularProgress size={18} color="inherit" /> : <WavingHand />
          }
          disabled={pending !== null}
          onClick={() => void arrive()}
        >
          {t('orders.arrived.cta', 'I’m here')}
        </Button>
        <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 0.75 }}>
          {t('orders.arrived.hint', 'Tap when you arrive. The restaurant gets a notice.')}
        </Typography>
        {errorAlert}
      </Box>
    );
  }

  const table = clientTableLabel(order);
  const since = arrivedTimeLabel(order.client_arrived_at, i18n.language || 'en');
  const title = table
    ? t('orders.arrived.checkedInTable', 'You’re checked in · Table {{table}}', {
        table: tableCore(table),
      })
    : t('orders.arrived.checkedIn', 'You’re checked in');
  return (
    <Box data-testid="arrival-control" sx={{ mb: 2 }}>
      <Stack
        data-testid="arrival-checked-in"
        direction="row"
        spacing={1.5}
        alignItems="center"
        sx={{
          p: 1.5,
          borderRadius: 2,
          border: '1px solid',
          borderColor: 'success.main',
          bgcolor: brandTokens.success.soft,
        }}
      >
        <Box
          sx={{
            width: 40,
            height: 40,
            borderRadius: '12px',
            bgcolor: 'success.main',
            color: 'success.contrastText',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <CheckCircle />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="subtitle2" fontWeight={800} sx={{ color: 'success.dark' }}>
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {since
              ? t('orders.arrived.since', 'The restaurant knows you’re here. Since {{time}}', {
                  time: since,
                })
              : t('orders.arrived.knows', 'The restaurant knows you’re here')}
          </Typography>
        </Box>
        <Button
          data-testid="arrival-undo"
          size="small"
          disabled={pending !== null}
          onClick={() => void undo()}
          aria-label={t('orders.arrived.undoA11y', 'Undo: tell the restaurant you are not here yet')}
        >
          {t('orders.arrived.undo', 'Undo')}
        </Button>
      </Stack>
      {errorAlert}
    </Box>
  );
}

/** Small green "Arrived · 12:52 PM" chip for order cards and rows, or nothing. */
export function OrderArrivedBadge({ order }: { order: OrderArrivedLike }) {
  const { t, i18n } = useTranslation();
  if (!hasArrived(order)) return null;
  const time = arrivedTimeLabel(order.client_arrived_at, i18n.language || 'en');
  return (
    <Chip
      data-testid="order-arrived-badge"
      size="small"
      icon={<WavingHand />}
      color="success"
      variant="outlined"
      label={
        time
          ? t('orders.arrived.badgeAt', 'Arrived · {{time}}', { time })
          : t('orders.arrived.badge', 'Arrived')
      }
      sx={{ alignSelf: 'flex-start', fontWeight: 700, bgcolor: brandTokens.success.soft }}
    />
  );
}

/** Green "Amina is here" banner at the top of the business order details. */
export function OrderArrivedBanner({ order }: { order: ArrivalOrder }) {
  const { t, i18n } = useTranslation();
  if (!hasArrived(order)) return null;
  const time = arrivedTimeLabel(order.client_arrived_at, i18n.language || 'en');
  const name = order.client?.user?.first_name?.trim();
  const table = clientTableLabel(order);
  const title = name
    ? t('orders.arrived.bannerName', '{{name}} is here', { name })
    : t('orders.arrived.bannerNoName', 'Your customer is here');
  const arrivedAt = time
    ? t('orders.arrived.bannerAt', 'Arrived {{time}}', { time })
    : t('orders.arrived.badge', 'Arrived');
  const detail = table
    ? t('orders.arrived.bannerAtTable', '{{arrived}} · Table {{table}}', {
        arrived: arrivedAt,
        table: tableCore(table),
      })
    : arrivedAt;
  return (
    <Stack
      data-testid="order-arrived-banner"
      role="status"
      direction="row"
      spacing={1.5}
      alignItems="center"
      sx={{
        mb: 2,
        p: 1.5,
        borderRadius: 2,
        border: '1px solid',
        borderColor: 'success.main',
        bgcolor: brandTokens.success.soft,
      }}
    >
      <Box
        sx={{
          width: 44,
          height: 44,
          borderRadius: '12px',
          bgcolor: 'success.main',
          color: 'success.contrastText',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <WavingHand />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="subtitle1" fontWeight={800} sx={{ color: 'success.dark' }}>
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {detail}
        </Typography>
      </Box>
    </Stack>
  );
}

/** Order details: the customer's button (client) or the "is here" banner (business). */
export function OrderArrivalSection({
  order,
  persona,
  onPatch,
  onStale,
}: {
  order: ArrivalOrder;
  persona: 'client' | 'business' | 'agent' | string;
  onPatch: (patch: Patch) => void;
  onStale?: () => void;
}) {
  if (persona === 'client') {
    return <ClientArrivalControl order={order} onPatch={onPatch} onStale={onStale} />;
  }
  if (persona === 'business') return <OrderArrivedBanner order={order} />;
  return null;
}
