import {
  Cancel,
  CheckCircle,
  AttachMoney as RefundIcon,
  LocalShipping,
  PaymentsOutlined,
} from '@mui/icons-material';
import {
  Box,
  Button,
  CircularProgress,
  TextField,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
  Alert,
  Stack,
} from '@mui/material';
import React, { useMemo, useRef, useState } from 'react';
import type { Country } from 'react-phone-number-input';
import {
  getCountryCallingCode,
  parsePhoneNumber,
} from 'react-phone-number-input';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  useOrdersApiPrefix,
  withOrdersApiPrefix,
} from '../../contexts/OrdersApiPrefixContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import {
  ConfirmOrderData,
  useBackendOrders,
} from '../../hooks/useBackendOrders';
import { useApiClient } from '../../hooks/useApiClient';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import type { OrderData } from '../../hooks/useOrderById';
import {
  businessMayCancelDeferredUncollectedOrder,
  businessMayCancelOrder,
} from '../../utils/orderUtils';
import {
  shouldOpenMmPhoneGateOnConfirmError,
  orderNeedsMmPhoneBeforeConfirm,
} from '../../utils/orderMmPhoneGate';
import { useShippingLabels } from '../../hooks/useShippingLabels';
import ConfirmOrderModal from '../business/ConfirmOrderModal';
import CookedFoodConfirmOrderModal from '../business/food/CookedFoodConfirmOrderModal';
import {
  isCookedFoodAwaitingClientPayment,
  isCookedFoodReadyFailEligible,
  shouldUseGuidedConfirmModal,
} from '../../utils/cookedFoodOrder';
import CancellationReasonModal from '../dialogs/CancellationReasonModal';
import FailPickupDialog from '../dialogs/FailPickupDialog';
import PickupNoshowDialog from '../dialogs/PickupNoshowDialog';
import { hasCashExceptionBlockingDeposit } from '../../utils/depositRemainder';
import { isCashAtPickupOrder } from '../../utils/cashAtPickup';
import { businessOrderItemsAmount } from '../../utils/businessOrderAmount';
import { formatMoney } from '../../utils/money';
import RequestPayAtPickupPaymentDialog from '../dialogs/RequestPayAtPickupPaymentDialog';
import { MobilePaymentPhoneVerifyModal } from '../dialogs/MobilePaymentPhoneVerifyModal';
import type { MobilePaymentPhone } from '../../hooks/useMobilePaymentPhones';

/** Print label is hidden for now (no feature flag; flip this constant to bring it back). */
const SHOW_PRINT_LABEL = false;

/** ISO 3166-1 alpha-2 from order addresses; falls back when missing or not a 2-letter code. */
function resolveOrderPhoneCountryIso2(order: OrderData): string {
  const raw =
    order.delivery_address?.country?.trim() ||
    order.business_location?.address?.country?.trim() ||
    '';
  if (/^[A-Za-z]{2}$/.test(raw)) {
    return raw.toUpperCase();
  }
  return 'GA';
}

function iso2ToFlagEmoji(iso2: string): string {
  return iso2
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));
}

function resolveReconcilePhoneRegion(order: OrderData): {
  iso2: Country;
  dial: string;
} {
  const raw = resolveOrderPhoneCountryIso2(order);
  try {
    const iso2 = raw.toUpperCase() as Country;
    const dial = getCountryCallingCode(iso2);
    return { iso2, dial };
  } catch {
    const iso2: Country = 'GA';
    return { iso2, dial: getCountryCallingCode(iso2) };
  }
}

function nationalDigitsToE164(
  iso2: Country,
  dial: string,
  nationalDigits: string
): string | undefined {
  const digits = nationalDigits.replace(/\D/g, '');
  if (!digits) {
    return undefined;
  }
  try {
    const parsed = parsePhoneNumber(`+${dial}${digits}`, iso2);
    if (!parsed?.isValid()) {
      return undefined;
    }
    return parsed.number;
  } catch {
    return undefined;
  }
}

const PRINT_LABEL_STATUSES = [
  'confirmed',
  'preparing',
  'ready_for_pickup',
  'assigned_to_agent',
  'picked_up',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'complete',
];

interface BusinessActionsProps {
  order: OrderData;
  /** May return the refresh promise; the cash dialog stays blocking until it settles. */
  onActionComplete?: () => void | Promise<unknown>;
  onShowNotification?: (
    message: string,
    severity: 'success' | 'error' | 'warning' | 'info'
  ) => void;
  onShowHistory?: () => void;
}

const BusinessActions: React.FC<BusinessActionsProps> = ({
  order,
  onActionComplete,
  onShowNotification,
  onShowHistory,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const ordersPrefix = useOrdersApiPrefix();
  const { isDelegationContext } = useUserProfileContext();
  const isDelegate =
    isDelegationContext || ordersPrefix === '/delegate';
  const { isStripeRail, isKnownMobileMoneyRail } = useIsStripeRail();
  const apiClient = useApiClient();
  const {
    confirmOrder,
    completePreparation,
    markOrderAsShipped,
    completeOrder,
    generateDeliveryOverwriteCode,
    reconcileCashException,
  } = useBackendOrders();
  const { printLabelAndPrint, loading: printLabelLoading } = useShippingLabels();
  const [loading, setLoading] = useState(false);
  const cashCompleteInFlightRef = useRef(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [cookedFoodConfirmOpen, setCookedFoodConfirmOpen] = useState(false);
  const [mmPhoneModalOpen, setMmPhoneModalOpen] = useState(false);
  const [reconcileDialogOpen, setReconcileDialogOpen] = useState(false);
  const [reconcileNationalDigits, setReconcileNationalDigits] = useState('');
  const [reconcileReference, setReconcileReference] = useState('');
  const [reconcileNotes, setReconcileNotes] = useState('');
  const reconcilePhoneRegion = useMemo(
    () => resolveReconcilePhoneRegion(order),
    [order]
  );

  const handlePrintLabel = async () => {
    try {
      await printLabelAndPrint(order.id, {
        onSuccess: () =>
          onShowNotification?.(
            t('orders.shippingLabel.printSuccess', 'Shipping label ready to print'),
            'success'
          ),
        onFallback: (msg) => onShowNotification?.(msg, 'warning'),
        fallbackMessage: t(
          'orders.shippingLabel.popupBlockedFallback',
          'Popup blocked. Label downloaded — open the file and print from your PDF viewer.'
        ),
      });
    } catch (e) {
      const msg =
        e instanceof Error
          ? e.message
          : t('orders.shippingLabel.printError', 'Could not generate shipping label');
      onShowNotification?.(msg, 'error');
    }
  };

  const canPrintLabel = PRINT_LABEL_STATUSES.includes(order.current_status || '');

  const handleCancelClick = () => {
    setCancelModalOpen(true);
  };

  const handleCancelSuccess = () => {
    onShowNotification?.(
      t('messages.orderCancelSuccess', 'Order cancelled successfully'),
      'success'
    );
    onActionComplete?.();
  };

  const handleCancelError = (errorMessage: string) => {
    onShowNotification?.(errorMessage, 'error');
  };

  const openMmPhoneConfirm = () => {
    setMmPhoneModalOpen(true);
    onShowNotification?.(
      t(
        'orders.confirmRequiresMmPhone',
        'Confirm that your mobile money number can receive payments before accepting this order.'
      ),
      'warning'
    );
  };

  const handleConfirmOrder = () => {
    if (orderNeedsMmPhoneBeforeConfirm(order, isStripeRail, isKnownMobileMoneyRail)) {
      openMmPhoneConfirm();
      return;
    }
    if (shouldUseGuidedConfirmModal(order)) {
      setCookedFoodConfirmOpen(true);
      return;
    }
    setConfirmModalOpen(true);
  };

  const handleMmPhoneCompleted = async (phone: MobilePaymentPhone) => {
    if (phone.is_verified && order.business_location_id && apiClient) {
      try {
        await apiClient.patch(
          `/business-items/locations/${order.business_location_id}`,
          { mobile_payment_phone_id: phone.id }
        );
      } catch {
        // Phone is verified; location link can be fixed on Locations. Still close.
      }
    }
    setMmPhoneModalOpen(false);
    onShowNotification?.(
      t(
        'orders.mmPhoneConfirmedRetry',
        'Mobile money number confirmed. You can accept the order now.'
      ),
      'success'
    );
    onActionComplete?.();
  };

  const handleConfirmOrderSuccess = async (data: ConfirmOrderData) => {
    setLoading(true);
    try {
      const result = await confirmOrder(data);
      onShowNotification?.(
        result.message ||
          t('messages.orderConfirmSuccess', 'Order confirmed successfully'),
        'success'
      );
      onActionComplete?.();
      setConfirmModalOpen(false);
      setCookedFoodConfirmOpen(false);
      return result;
    } catch (error: unknown) {
      if (shouldOpenMmPhoneGateOnConfirmError(error, isStripeRail, order)) {
        setConfirmModalOpen(false);
        setCookedFoodConfirmOpen(false);
        openMmPhoneConfirm();
        return;
      }
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const handleMarkShipped = async () => {
    setLoading(true);
    try {
      await markOrderAsShipped(order.id);
      onShowNotification?.(
        t('messages.orderMarkShippedSuccess', 'Order marked as shipped'),
        'success'
      );
      onActionComplete?.();
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : t('messages.orderMarkShippedError', 'Failed to mark order as shipped');
      onShowNotification?.(errorMessage, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCompletePreparation = async () => {
    setLoading(true);
    try {
      await completePreparation({ orderId: order.id });
      onShowNotification?.(
        t(
          'messages.orderCompletePreparationSuccess',
          'Order preparation completed successfully'
        ),
        'success'
      );
      onActionComplete?.();
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : t(
              'messages.orderCompletePreparationError',
              'Failed to complete preparation'
            );
      onShowNotification?.(errorMessage, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteOrder = async () => {
    setLoading(true);
    try {
      await completeOrder({ orderId: order.id });
      onShowNotification?.(
        t('messages.orderCompleteSuccess', 'Order completed successfully'),
        'success'
      );
      onActionComplete?.();
    } catch (error: any) {
      onShowNotification?.(
        error?.message ||
          t('messages.orderCompleteError', 'Failed to complete order'),
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  const [overwriteCodeDialogOpen, setOverwriteCodeDialogOpen] = useState(false);
  const [overwriteCode, setOverwriteCode] = useState<string | null>(null);
  const [pickupPaymentDialogOpen, setPickupPaymentDialogOpen] = useState(false);
  const [failPickupDialogOpen, setFailPickupDialogOpen] = useState(false);
  const [noshowDialogOpen, setNoshowDialogOpen] = useState(false);
  const [cashCompleteDialogOpen, setCashCompleteDialogOpen] = useState(false);

  const handleGenerateOverwriteCode = async () => {
    setLoading(true);
    setOverwriteCode(null);
    try {
      const { overwriteCode: code } = await generateDeliveryOverwriteCode(
        order.id
      );
      setOverwriteCode(code);
      setOverwriteCodeDialogOpen(true);
      onShowNotification?.(
        t('orders.overwriteCode.generated', 'Overwrite code generated. Share it with the agent.'),
        'success'
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : t('orders.overwriteCode.error', 'Failed to generate overwrite code');
      onShowNotification?.(errorMessage, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleReconcileCashException = async () => {
    const phone = nationalDigitsToE164(
      reconcilePhoneRegion.iso2,
      reconcilePhoneRegion.dial,
      reconcileNationalDigits
    );
    if (!phone) {
      onShowNotification?.(
        t(
          'orders.reconciliation.phoneRequired',
          'Enter a valid national phone number (without country code) for the country shown.'
        ),
        'error'
      );
      return;
    }
    setLoading(true);
    try {
      await reconcileCashException(
        order.id,
        phone,
        reconcileReference || undefined,
        reconcileNotes || undefined
      );
      setReconcileDialogOpen(false);
      setReconcileNationalDigits('');
      setReconcileReference('');
      setReconcileNotes('');
      onShowNotification?.(
        t(
          'orders.reconciliation.reconciled',
          'Cash exception reconciled successfully'
        ),
        'success'
      );
      onActionComplete?.();
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : t(
              'orders.reconciliation.error',
              'Failed to reconcile cash exception'
            );
      onShowNotification?.(errorMessage, 'error');
    } finally {
      setLoading(false);
    }
  };

  const getAvailableActions = () => {
    const actions: Array<{
      label: string;
      action: () => void | Promise<void>;
      color: 'success' | 'primary' | 'error' | 'warning';
      icon: JSX.Element;
      isPrintLabel?: boolean;
    }> = [];

    // Owner-only: no /delegate equivalents (matches mobile DELEGATE_HIDDEN_ACTIONS)
    if (
      !isDelegate &&
      order.reconciliation_status === 'pending_manual_reconciliation' &&
      !hasCashExceptionBlockingDeposit(order)
    ) {
      actions.push({
        label: t('orders.reconciliation.button', 'Reconcile cash exception'),
        action: () => setReconcileDialogOpen(true),
        color: 'warning' as const,
        icon: <RefundIcon />,
      });
    }

    switch (order.current_status) {
      case 'pending':
        actions.push({
          label: t('orderActions.confirmOrder', 'Confirm Order'),
          action: handleConfirmOrder,
          color: 'success' as const,
          icon: <CheckCircle />,
        });
        actions.push({
          label: t('orderActions.cancelShort', 'Cancel'),
          action: handleCancelClick,
          color: 'error' as const,
          icon: <Cancel />,
        });
        break;

      case 'confirmed':
      case 'preparing':
      case 'awaiting_shipment':
        if (
          isCookedFoodAwaitingClientPayment(order) &&
          ['confirmed', 'preparing'].includes(order.current_status || '')
        ) {
          actions.push({
            label: t('orderActions.cancelShort', 'Cancel'),
            action: handleCancelClick,
            color: 'error' as const,
            icon: <Cancel />,
          });
          break;
        }
        if (order.fulfillment_method === 'shipping') {
          actions.push({
            label: t('orderActions.markAsShipped', 'Mark as shipped'),
            action: handleMarkShipped,
            color: 'success' as const,
            icon: <LocalShipping />,
          });
        } else if (order.current_status !== 'awaiting_shipment') {
          actions.push({
            label:
              order.current_status === 'preparing'
                ? t('orderActions.completePreparation', 'Complete Preparation')
                : t('orderActions.readyForPickup', 'Ready'),
            action: handleCompletePreparation,
            color: 'success' as const,
            icon: <CheckCircle />,
          });
        }
        if (businessMayCancelOrder(order)) {
          actions.push({
            label: t('orderActions.cancelShort', 'Cancel'),
            action: handleCancelClick,
            color: 'error' as const,
            icon: <Cancel />,
          });
        }
        break;

      case 'out_for_delivery':
      case 'awaiting_client_confirmation':
      case 'pending_auto_complete':
        if (!isDelegate) {
          actions.push({
            label: t('orders.overwriteCode.button', 'Generate overwrite code'),
            action: handleGenerateOverwriteCode,
            color: 'primary' as const,
            icon: <CheckCircle />,
          });
        }
        break;

      case 'ready_for_pickup':
        if (order.fulfillment_method === 'shipping') {
          actions.push({
            label: t('orderActions.markAsShipped', 'Mark as shipped'),
            action: handleMarkShipped,
            color: 'success' as const,
            icon: <LocalShipping />,
          });
          break;
        }
        if (order.fulfillment_method === 'pickup') {
          if (isCashAtPickupOrder(order)) {
            actions.push({
              label: t(
                'orders.cashAtPickup.merchant.completeCta',
                'Cash received — Complete order'
              ),
              action: () => setCashCompleteDialogOpen(true),
              color: 'success' as const,
              icon: <CheckCircle />,
            });
            actions.push({
              label: t('orders.cashAtPickup.merchant.markNoShow', 'Mark No-Show'),
              action: () => setNoshowDialogOpen(true),
              color: 'error' as const,
              icon: <Cancel />,
            });
            break;
          }
          actions.push({
            label: t('orderActions.pickupFollowUp', 'Pickup follow-up'),
            action: () => setNoshowDialogOpen(true),
            color: 'primary' as const,
            icon: <LocalShipping />,
          });
          const paid =
            order.payment_status === 'paid' ||
            order.payment_status === 'authorized';
          if (
            !paid &&
            order.payment_timing === 'pay_at_pickup' &&
            order.pay_after_merchant_confirm !== true
          ) {
            actions.push({
              label: t(
                'orderActions.requestPickupPayment',
                'Request pickup payment'
              ),
              action: () => setPickupPaymentDialogOpen(true),
              color: 'primary' as const,
              icon: <PaymentsOutlined />,
            });
          }
          break;
        }
        if (isCookedFoodReadyFailEligible(order as any)) {
          actions.push({
            label: t('orderActions.failPickup', 'Mark pickup failed'),
            action: () => setFailPickupDialogOpen(true),
            color: 'error' as const,
            icon: <Cancel />,
          });
          break;
        }
        break;

      case 'delivered':
        if (!isDelegate) {
          actions.push({
            label: t('orderActions.completeShort', 'Complete'),
            action: handleCompleteOrder,
            color: 'success' as const,
            icon: <CheckCircle />,
          });
        }
        break;

      case 'complete':
        break;

      case 'refund_requested':
        if (!isDelegate) {
          actions.push({
            label: t(
              'orders.refunds.manageInDashboard',
              'Manage refund request'
            ),
            action: () => navigate('/business/refunds'),
            color: 'warning' as const,
            icon: <RefundIcon />,
          });
        }
        break;

      case 'refund_approved_full':
      case 'refund_approved_partial':
      case 'refund_approved_replace':
      case 'refund_rejected':
      case 'refunded':
        break;

      case 'failed':
      case 'cancelled':
        break;

      default:
        break;
    }

    const hasCancelAction = actions.some((a) => a.action === handleCancelClick);
    if (
      businessMayCancelDeferredUncollectedOrder(order) &&
      !hasCancelAction
    ) {
      actions.push({
        label: t('orderActions.cancelShort', 'Cancel'),
        action: handleCancelClick,
        color: 'error' as const,
        icon: <Cancel />,
      });
    }

    // TODO(print-label): hidden for now at Samuel's request (2026-12-12). Set SHOW_PRINT_LABEL to true to restore it.
    if (SHOW_PRINT_LABEL && !isDelegate && canPrintLabel) {
      actions.push({
        label: t('orderActions.printLabel', 'Print label'),
        action: handlePrintLabel,
        color: 'primary' as const,
        icon: <LocalShipping />,
        isPrintLabel: true,
      });
    }

    return actions;
  };

  const availableActions = getAvailableActions();

  if (availableActions.length === 0) {
    return null;
  }

  return (
    <>
      <Box
        sx={{
          display: 'flex',
          gap: 2,
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
        }}
      >
        {availableActions.map((action, index) => {
          const isLoadingAction = action.isPrintLabel
            ? printLabelLoading
            : loading && action.action !== handleCancelClick;
          return (
            <Button
              key={index}
              variant="outlined"
              color={action.color}
              onClick={action.action}
              disabled={isLoadingAction}
              startIcon={
                isLoadingAction ? <CircularProgress size={16} /> : action.icon
              }
              sx={{ minWidth: 120, whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              {action.label}
            </Button>
          );
        })}
      </Box>

      {/* Cancellation Reason Modal */}
      <CancellationReasonModal
        open={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        order={order}
        persona="business"
        onSuccess={handleCancelSuccess}
        onError={handleCancelError}
      />

      {/* Confirm Order Modal */}
      <ConfirmOrderModal
        open={confirmModalOpen}
        order={order}
        onClose={() => setConfirmModalOpen(false)}
        onConfirm={handleConfirmOrderSuccess}
        loading={loading}
      />

      <CookedFoodConfirmOrderModal
        open={cookedFoodConfirmOpen}
        order={order}
        onClose={() => setCookedFoodConfirmOpen(false)}
        onConfirm={handleConfirmOrderSuccess}
        loading={loading}
      />

      <MobilePaymentPhoneVerifyModal
        open={mmPhoneModalOpen}
        mode="add"
        onClose={() => setMmPhoneModalOpen(false)}
        onCompleted={(phone) => {
          void handleMmPhoneCompleted(phone);
        }}
      />

      {/* Overwrite code dialog */}
      <Dialog
        open={overwriteCodeDialogOpen}
        onClose={() => {
          setOverwriteCodeDialogOpen(false);
          setOverwriteCode(null);
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          {t('orders.overwriteCode.title', 'Delivery overwrite code')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t(
              'orders.overwriteCode.shareWithAgent',
              'Share this code with the delivery agent so they can complete the order without the client’s code.'
            )}
          </Typography>
          {overwriteCode && (
            <Typography
              variant="h6"
              component="div"
              sx={{
                fontFamily: 'monospace',
                letterSpacing: 2,
                py: 1,
              }}
            >
              {overwriteCode}
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setOverwriteCodeDialogOpen(false);
              setOverwriteCode(null);
            }}
          >
            {t('common.close', 'Close')}
          </Button>
        </DialogActions>
      </Dialog>

      <RequestPayAtPickupPaymentDialog
        open={pickupPaymentDialogOpen}
        order={order}
        onClose={() => setPickupPaymentDialogOpen(false)}
        onSuccess={() => {
          onShowNotification?.(
            t(
              'orders.pickup.paymentRequestSent',
              'Payment request sent to the client.'
            ),
            'success'
          );
          onActionComplete?.();
        }}
      />

      <Dialog
        open={reconcileDialogOpen}
        onClose={() => setReconcileDialogOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {t('orders.reconciliation.title', 'Reconcile cash exception')}
        </DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2 }}>
            <Typography variant="body2">
              {t(
                'orders.reconciliation.warning',
                'This order was completed with a cash exception. Enter the mobile money number to charge for the order total. When payment succeeds, payouts run without using the client in-app wallet.'
              )}
            </Typography>
          </Alert>
          <Stack
            direction="row"
            spacing={1.5}
            alignItems="flex-start"
            sx={{ mb: 2 }}
          >
            <TextField
              label={t('orders.reconciliation.countryCode', 'Country code')}
              value={`${iso2ToFlagEmoji(reconcilePhoneRegion.iso2)} +${
                reconcilePhoneRegion.dial
              } (${reconcilePhoneRegion.iso2})`}
              InputProps={{ readOnly: true }}
              disabled={loading}
              sx={{
                width: { xs: 150, sm: 180 },
                flexShrink: 0,
                '& .MuiInputBase-input': { cursor: 'default' },
              }}
            />
            <TextField
              fullWidth
              required
              label={t(
                'orders.reconciliation.nationalNumber',
                'Phone number'
              )}
              value={reconcileNationalDigits}
              onChange={(e) =>
                setReconcileNationalDigits(e.target.value.replace(/\D/g, ''))
              }
              disabled={loading}
              autoComplete="tel-national"
              placeholder={t(
                'orders.reconciliation.nationalNumberPlaceholder',
                'National number without country code'
              )}
            />
          </Stack>
          <TextField
            fullWidth
            label={t('orders.reconciliation.reference', 'Reference (optional)')}
            value={reconcileReference}
            onChange={(e) => setReconcileReference(e.target.value)}
            disabled={loading}
            sx={{ mb: 2 }}
          />
          <TextField
            fullWidth
            multiline
            minRows={3}
            label={t('orders.reconciliation.notes', 'Notes (optional)')}
            value={reconcileNotes}
            onChange={(e) => setReconcileNotes(e.target.value)}
            disabled={loading}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReconcileDialogOpen(false)} disabled={loading}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="contained"
            color="warning"
            onClick={handleReconcileCashException}
            disabled={loading}
          >
            {t('orders.reconciliation.confirm', 'Mark reconciled')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={cashCompleteDialogOpen}
        onClose={() => !loading && setCashCompleteDialogOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          {t(
            'orders.cashAtPickup.merchant.completeConfirmTitle',
            'Confirm cash received'
          )}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 1.5 }}>
            {t(
              'orders.cashAtPickup.merchant.completeConfirmBody',
              'Confirm that you have collected {{amount}} in cash for order #{{orderNumber}}. This will complete the order with 0% Rendasua commission.',
              {
                amount: formatMoney(
                  businessOrderItemsAmount(order),
                  order.currency
                ),
                orderNumber: order.order_number,
              }
            )}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setCashCompleteDialogOpen(false)}
            disabled={loading}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="contained"
            color="success"
            disabled={loading}
            data-testid="confirm-cash-pickup-complete"
            startIcon={
              loading ? <CircularProgress size={16} color="inherit" /> : undefined
            }
            onClick={async () => {
              if (!apiClient || loading || cashCompleteInFlightRef.current) return;
              cashCompleteInFlightRef.current = true;
              setLoading(true);
              try {
                await apiClient.post(
                  withOrdersApiPrefix(
                    ordersPrefix,
                    '/orders/' + order.id + '/complete-cash-pickup'
                  )
                );
                setCashCompleteDialogOpen(false);
                onShowNotification?.(
                  t(
                    'orders.cashAtPickup.merchant.completedSuccess',
                    'Cash received — order completed.'
                  ),
                  'success'
                );
                try {
                  await onActionComplete?.();
                } catch {
                  // A failed refresh must not surface as a completion error.
                }
              } catch (err: any) {
                onShowNotification?.(
                  err?.response?.data?.message ||
                    t(
                      'orders.cashAtPickup.merchant.completeError',
                      'Could not complete this Cash at Pickup order.'
                    ),
                  'error'
                );
              } finally {
                setLoading(false);
                cashCompleteInFlightRef.current = false;
              }
            }}
          >
            {t(
              'orders.cashAtPickup.merchant.completeCta',
              'Cash received — Complete order'
            )}
          </Button>
        </DialogActions>
      </Dialog>

      <PickupNoshowDialog
        open={noshowDialogOpen}
        order={order}
        onClose={() => setNoshowDialogOpen(false)}
        onSuccess={() => onActionComplete?.()}
      />

      <FailPickupDialog
        open={failPickupDialogOpen}
        order={order}
        onClose={() => setFailPickupDialogOpen(false)}
        onSuccess={() => {
          onActionComplete?.();
        }}
      />
    </>
  );
};

export default BusinessActions;
