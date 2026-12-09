import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import AssignmentTurnedInOutlinedIcon from '@mui/icons-material/AssignmentTurnedInOutlined';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  Stack,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import {
  useOrderReadyReminder,
  type OrderReadyReminderUiState,
} from '../../hooks/useOrderReadyReminder';
import type { OrderData } from '../../hooks/useOrderById';
import {
  formatReminderItemLabel,
  formatReminderPickupTime,
  type OrderReadyReminderPayload,
} from '../../utils/orderReadyReminder';

const NOTICE_KEYS: Partial<Record<OrderReadyReminderUiState, [string, string]>> = {
  already_ready: [
    'orders.readyReminder.alreadyReady',
    'This order is already marked ready.',
  ],
  closed: ['orders.readyReminder.closed', 'This order was cancelled.'],
  not_ready_to_mark: [
    'orders.readyReminder.notReadyToMark',
    'This order can’t be marked ready right now.',
  ],
  done: ['orders.readyReminder.done', 'Order marked ready.'],
};

export interface OrderReadyReminderViewProps {
  payload: OrderReadyReminderPayload;
  order: OrderData | null;
  uiState: OrderReadyReminderUiState;
  failed: boolean;
  error: string | null;
  onYes: () => void;
  onNotYet: () => void;
  onViewOrder: () => void;
}

/** Dialog body: order, item, time, and the Yes / Not yet answer. Presentational. */
export function OrderReadyReminderView({
  payload,
  order,
  uiState,
  failed,
  error,
  onYes,
  onNotYet,
  onViewOrder,
}: OrderReadyReminderViewProps) {
  const { t, i18n } = useTranslation();
  const orderNumber = payload.orderNumber || order?.order_number || '';
  const firstItem = order?.order_items?.[0];
  const item = formatReminderItemLabel(
    payload.itemName || firstItem?.item_name || firstItem?.item?.name || '',
    payload.itemCount || order?.order_items?.length || 0
  );
  const window = order?.delivery_time_windows?.find((w) => w.is_confirmed) ??
    order?.delivery_time_windows?.[0];
  const time = formatReminderPickupTime(
    window?.time_slot_start,
    payload.pickupAt,
    i18n.language
  );
  const notice = NOTICE_KEYS[uiState];
  const asking =
    uiState === 'checking' || uiState === 'ask' || uiState === 'submitting';
  const submitting = uiState === 'submitting';

  return (
    <>
      <DialogContent sx={{ pt: 3 }}>
        <Stack spacing={2} alignItems="center" data-testid="order-ready-reminder">
          <Box
            sx={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              bgcolor: '#D6E4F7',
              color: '#0A4FB5',
            }}
          >
            {uiState === 'done' ? (
              <CheckCircleOutlineIcon fontSize="large" />
            ) : (
              <AssignmentTurnedInOutlinedIcon fontSize="large" />
            )}
          </Box>
          <Typography
            component="h2"
            variant="h6"
            sx={{ textAlign: 'center', fontWeight: 600 }}
          >
            {orderNumber
              ? t('orders.readyReminder.title', 'Is order {{orderNumber}} ready?', {
                  orderNumber,
                })
              : t('orders.readyReminder.titleNoNumber', 'Is this order ready?')}
          </Typography>
          {item || time ? (
            <Box
              sx={{
                width: '100%',
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: 2,
                p: 2,
                bgcolor: 'background.default',
              }}
            >
              {item ? (
                <Typography variant="body1" sx={{ fontWeight: 600 }}>
                  {item}
                </Typography>
              ) : null}
              {time ? (
                <Stack
                  direction="row"
                  spacing={0.75}
                  alignItems="center"
                  sx={{ mt: item ? 0.5 : 0, color: 'text.secondary' }}
                >
                  <AccessTimeIcon sx={{ fontSize: 16 }} />
                  <Typography variant="body2">
                    {t('orders.readyReminder.readyBy', 'Ready by {{time}}', { time })}
                  </Typography>
                </Stack>
              ) : null}
            </Box>
          ) : null}
          {notice ? (
            <Typography
              variant="body2"
              sx={{
                textAlign: 'center',
                color: uiState === 'done' ? '#0A4FB5' : 'text.secondary',
              }}
            >
              {t(notice[0], notice[1])}
            </Typography>
          ) : null}
          {failed ? (
            <Alert severity="error" sx={{ width: '100%' }}>
              {error ||
                t(
                  'orders.readyReminder.error',
                  'Could not mark the order ready. Please try again.'
                )}
            </Alert>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{ flexDirection: 'column', alignItems: 'stretch', gap: 1, p: 2, '& > :not(style) ~ :not(style)': { ml: 0 } }}
      >
        {asking ? (
          <>
            <Button
              variant="contained"
              onClick={onYes}
              disabled={submitting || uiState === 'checking'}
              startIcon={
                submitting ? <CircularProgress size={16} color="inherit" /> : undefined
              }
              data-testid="order-ready-reminder-yes"
            >
              {t('orders.readyReminder.yes', 'Yes, it’s ready')}
            </Button>
            <Button
              variant="outlined"
              onClick={onNotYet}
              disabled={submitting}
              data-testid="order-ready-reminder-not-yet"
            >
              {t('orders.readyReminder.notYet', 'Not yet')}
            </Button>
          </>
        ) : (
          <Button
            variant="contained"
            onClick={onNotYet}
            data-testid="order-ready-reminder-close"
          >
            {t('common.close', 'Close')}
          </Button>
        )}
        <Button
          variant="text"
          onClick={onViewOrder}
          disabled={submitting}
          data-testid="order-ready-reminder-view"
        >
          {t('orders.readyReminder.viewOrder', 'View order')}
        </Button>
      </DialogActions>
    </>
  );
}

/** App-root dialog for the scheduled-order "Is order N ready?" reminder push. */
export function OrderReadyReminderOverlay() {
  const reminder = useOrderReadyReminder();
  return (
    <Dialog open={reminder.visible} onClose={reminder.dismiss} fullWidth maxWidth="xs">
      {reminder.payload ? (
        <OrderReadyReminderView
          payload={reminder.payload}
          order={reminder.order}
          uiState={reminder.uiState}
          failed={reminder.failed}
          error={reminder.error}
          onYes={() => void reminder.confirmReady()}
          onNotYet={reminder.dismiss}
          onViewOrder={reminder.viewOrder}
        />
      ) : null}
    </Dialog>
  );
}

export default OrderReadyReminderOverlay;
