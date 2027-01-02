import { Cancel, CheckCircle, LocalShipping } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { APP_FEATURES } from '../../constants/appFeatures';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import {
  type ClaimAvailabilityResult,
  useAgentOrders,
} from '../../hooks/useAgentOrders';
import { useOpenOrders } from '../../hooks/useOpenOrders';
import { useMobilePaymentPhones } from '../../hooks/useMobilePaymentPhones';
import { useStripeConnect } from '../../hooks/useStripeConnect';
import { pickClaimTopupPhone } from '../../utils/defaultClaimTopupPhone';
import { buildClaimAwaitingPaymentTo } from '../../utils/momoAwaitingPaymentNav';
import { useBackendOrders } from '../../hooks/useBackendOrders';
import type { OrderData } from '../../hooks/useOrderById';
import ConfirmationModal from '../common/ConfirmationModal';
import CompleteDeliveryDialog from '../dialogs/CompleteDeliveryDialog';
import ClientCouldNotConfirmDialog from '../dialogs/ClientCouldNotConfirmDialog';
import AgentWaitingForClient from './AgentWaitingForClient';
import { useDeliveryConfirmation } from '../../hooks/useDeliveryConfirmation';
import { resolveAgentOrderPrimaryCta } from '../../utils/resolveAgentOrderPrimaryCta';
import { pickupFeedback, pickupPatch } from '../../utils/agentPickupResult';
import { resolveUsesLegacyPin } from '../../utils/deliveryConfirmationUi';
import type { DeliveryProofPhotoInput } from '../../types/deliveryConfirmation';
import MarkDeliveryAsFailedDialog from '../dialogs/MarkDeliveryAsFailedDialog';
import { formatCashAmount } from '../../utils/cashAtDelivery';
import type { DeliveryProblemReimbursement } from '../../utils/deliveryProblem';
import RequestPayAtDeliveryPaymentDialog from '../dialogs/RequestPayAtDeliveryPaymentDialog';
import { orderNeedsPayAtDeliveryAgentActions } from '../../utils/orderPaymentAgentActions';
import { isUnpaidPayAfterAgentAssignedOrder } from '../../utils/payAfterConfirm';
import { useApiClient } from '../../hooks/useApiClient';
import { canRequestCashDeliveryMobileMoney, cashCollectionCopy, isCashAtDeliveryOrder, type CashAtDeliveryOrderLike } from '../../utils/cashAtDelivery';
import CompleteDeliverySheet from './CompleteDeliverySheet';
import {
  type CompleteDeliveryStep,
  completeDeliveryCopy,
  hasPendingDoorstepRequest,
  isCompleteDeliveryDone,
  maskDoorstepPhone,
} from '../../utils/completeDelivery';
import { hasCashExceptionBlockingDeposit } from '../../utils/depositRemainder';
import ClaimOrderDialog from './ClaimOrderDialog';
import { formatMoney } from '../../utils/money';

interface AgentActionsProps {
  order: OrderData;
  agentAccounts?: any[];
  onActionComplete?: () => void;
  /** Apply the status returned by pickup before the parent refreshes. */
  onPickupResult?: (patch: Partial<OrderData>) => void;
  onShowNotification?: (
    message: string,
    severity: 'success' | 'error' | 'warning' | 'info'
  ) => void;
  mobileView?: boolean;
}

const AgentActions: React.FC<AgentActionsProps> = ({
  order,
  agentAccounts = [],
  onActionComplete,
  onPickupResult,
  onShowNotification,
  mobileView = false,
}) => {
  const { t, i18n } = useTranslation();
  const apiClient = useApiClient();
  // Pay on delivery: one "Complete delivery" button opens a sheet (cash with a quick confirm, or a payment request).
  const [completeSheetOpen, setCompleteSheetOpen] = useState(false);
  const [completeStep, setCompleteStep] = useState<CompleteDeliveryStep>('choose');
  const [completeBusy, setCompleteBusy] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [completeNotice, setCompleteNotice] = useState<string | null>(null);
  const [requestPhoneMasked, setRequestPhoneMasked] = useState<string | null>(null);
  const [cashConfirmedHere, setCashConfirmedHere] = useState(false);
  const completeRequestInFlight = useRef(false);
  const sawPendingDoorstepRequest = useRef(false);
  const completedShownForOrder = useRef<string | null>(null);
  const cashDelivery = isCashAtDeliveryOrder(order);
  const cashCopy = cashCollectionCopy(order as unknown as CashAtDeliveryOrderLike, i18n?.language);
  const completeCopy = completeDeliveryCopy(i18n?.language);
  const navigate = useNavigate();
  const { profile } = useUserProfileContext();
  const { phones: momoPhones } = useMobilePaymentPhones(true);
  const claimPhone = useMemo(
    () => pickClaimTopupPhone(momoPhones, profile?.phone_number),
    [momoPhones, profile?.phone_number]
  );
  const { canClaim: ordersCanClaim } = useOpenOrders();
  const { startOnboarding, status: connectStatus } = useStripeConnect();
  const isStripeRail = connectStatus?.paymentRail === 'stripe';
  const agentOrders = useAgentOrders({ skipInitialListFetch: true });
  const backendOrders = useBackendOrders();
  const [loading, setLoading] = useState(false);
  const [showClaimDialog, setShowClaimDialog] = useState(false);
  const [claimError, setClaimError] = useState<string | undefined>();
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    action: string;
    label: string;
    color: 'primary' | 'secondary' | 'success' | 'error' | 'info' | 'warning';
  } | null>(null);
  const [showClaimConfirmation, setShowClaimConfirmation] = useState(false);
  const [showFailDeliveryDialog, setShowFailDeliveryDialog] = useState(false);
  const [showCompleteDeliveryDialog, setShowCompleteDeliveryDialog] =
    useState(false);
  const [showCashExceptionDialog, setShowCashExceptionDialog] = useState(false);
  const [cashExceptionNotes, setCashExceptionNotes] = useState('');
  const [showRequestPaymentDialog, setShowRequestPaymentDialog] = useState(false);
  const [showFallbackDialog, setShowFallbackDialog] = useState(false);
  const [fallbackError, setFallbackError] = useState<string | null>(null);
  const { state: confirmState, refetch: refetchConfirm } = useDeliveryConfirmation(
    order.id,
    order.current_status,
    order.fulfillment_method
  );
  const usesLegacyPin = resolveUsesLegacyPin(confirmState);
  const primaryCta = resolveAgentOrderPrimaryCta({
    status: order.current_status,
    assignedAgentId: order.assigned_agent_id,
    agentSuspended: profile?.agent?.status === 'suspended',
    needsPayAtDeliveryActions: orderNeedsPayAtDeliveryAgentActions(order),
    cashAtDelivery: cashDelivery,
    canSubmitFallback: confirmState?.canSubmitFallback === true,
  });
  const [claimHoldAmount, setClaimHoldAmount] = useState(
    order.agent_hold_amount || 0
  );

  /** Blocks double-submit before React re-renders `loading` onto buttons. */
  const actionInFlightRef = useRef(false);

  const runExclusiveAction = async (fn: () => Promise<void>): Promise<void> => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    try {
      await fn();
    } finally {
      actionInFlightRef.current = false;
    }
  };

  const formatCurrency = (amount: number, currency = 'USD') => {
    return formatMoney(amount, currency);
  };

  // Check if agent has sufficient funds to claim the order
  const hasSufficientFunds = () => {
    if (!agentAccounts?.length) return false; // Assume sufficient if no account data

    // Use hold amount from order (calculated by backend)
    const requiredHoldAmount = order.agent_hold_amount || 0;

    // Check if agent has sufficient balance in the order's currency
    const accountForCurrency = agentAccounts.find(
      (account) => account.currency === order.currency
    );

    if (!accountForCurrency) return false; // No account for this currency

    return accountForCurrency.available_balance >= requiredHoldAmount;
  };

  const handlePickUp = async () => {
    if (!profile?.id) {
      onShowNotification?.(
        t('messages.agentProfileNotFound', 'Agent profile not found'),
        'error'
      );
      return;
    }

    await runExclusiveAction(async () => {
      setLoading(true);
      try {
        const result = await agentOrders.pickUpOrder(order.id);
        const patch = pickupPatch(order.id, result);
        if (Object.keys(patch).length > 0) {
          onPickupResult?.(patch as Partial<OrderData>);
        }
        const feedback = pickupFeedback(result, order);
        const orderNumber = result?.order_number || order.order_number;
        if (feedback) {
          onShowNotification?.(
            feedback.fallback
              ? t('orderActions.pickupResult.fallback', {
                  defaultValue:
                    'Order {{orderNumber}} picked up, but it is not out for delivery yet. Use the out for delivery button to continue.',
                  orderNumber,
                })
              : t('orderActions.pickupResult.outForDelivery', {
                  defaultValue: 'Order {{orderNumber}} picked up and out for delivery.',
                  orderNumber,
                }),
            feedback.fallback ? 'warning' : 'success'
          );
        } else {
          onShowNotification?.(
            t('orderActions.pickupResult.pickedUp', {
              defaultValue: 'Order {{orderNumber}} picked up successfully',
              orderNumber,
            }),
            'success'
          );
        }
        onActionComplete?.();
      } catch (error: any) {
        onShowNotification?.(
          error.message ||
            t('messages.orderPickupError', 'Failed to pick up order'),
          'error'
        );
      } finally {
        setLoading(false);
      }
    });
  };

  const handleClaim = async () => {
    if (!ordersCanClaim) {
      if (isStripeRail) {
        await startOnboarding();
      } else {
        navigate('/documents');
      }
      return;
    }

    if (!profile?.id) {
      onShowNotification?.(
        t('messages.agentProfileNotFound', 'Agent profile not found'),
        'error'
      );
      return;
    }

    await runExclusiveAction(async () => {
      setLoading(true);
      try {
        const claimAvailability: ClaimAvailabilityResult =
          await agentOrders.checkClaimAvailability(order.id);
        setClaimHoldAmount(claimAvailability.holdAmount || 0);

        if (!claimAvailability.orderOpenStatus) {
          onShowNotification?.(
            claimAvailability.message ||
              t(
                'orders.orderNoLongerOpenMessage',
                'This order is no longer open for claim.'
              ),
            'warning'
          );
          onActionComplete?.();
          return;
        }

        if (claimAvailability.hasEnoughFundsForHold) {
          setShowClaimConfirmation(true);
        } else {
          setShowClaimDialog(true);
        }
      } catch (error: any) {
        if (hasSufficientFunds()) {
          setShowClaimConfirmation(true);
        } else {
          setShowClaimDialog(true);
        }
        onShowNotification?.(
          error.message ||
            t('messages.orderClaimError', 'Failed to check claim availability'),
          'error'
        );
      } finally {
        setLoading(false);
      }
    });
  };

  const handleConfirmClaim = async () => {
    if (!profile?.id) {
      onShowNotification?.(
        t('messages.agentProfileNotFound', 'Agent profile not found'),
        'error'
      );
      return;
    }

    await runExclusiveAction(async () => {
      setShowClaimConfirmation(false);
      setLoading(true);
      try {
        const claimAvailability = await agentOrders.checkClaimAvailability(
          order.id
        );
        setClaimHoldAmount(claimAvailability.holdAmount || 0);
        if (!claimAvailability.orderOpenStatus) {
          onShowNotification?.(
            claimAvailability.message ||
              t(
                'orders.orderNoLongerOpenMessage',
                'This order is no longer open for claim.'
              ),
            'warning'
          );
          onActionComplete?.();
          return;
        }
        if (claimAvailability.needsTopUpToClaim) {
          setShowClaimDialog(true);
          return;
        }

        const result = await agentOrders.getOrderForPickup(order.id);
        onShowNotification?.(
          t(
            'messages.orderAssignedSuccess',
            `Order ${result.order.order_number} claimed successfully`
          ),
          'success'
        );
        onActionComplete?.();
      } catch (error: any) {
        onShowNotification?.(
          error.message ||
            t('messages.orderClaimError', 'Failed to claim order'),
          'error'
        );
      } finally {
        setLoading(false);
      }
    });
  };

  const handleClaimWithTopup = async (phoneNumber?: string) => {
    await runExclusiveAction(async () => {
      setLoading(true);
      setClaimError(undefined);

      try {
        const claimAvailability = await agentOrders.checkClaimAvailability(
          order.id
        );
        setClaimHoldAmount(claimAvailability.holdAmount || 0);

        if (!claimAvailability.orderOpenStatus) {
          setShowClaimDialog(false);
          onShowNotification?.(
            claimAvailability.message ||
              t(
                'orders.orderNoLongerOpenMessage',
                'This order is no longer open for claim.'
              ),
            'warning'
          );
          onActionComplete?.();
          return;
        }

        if (claimAvailability.hasEnoughFundsForHold) {
          setShowClaimDialog(false);
          setShowClaimConfirmation(true);
          return;
        }

        const result = await agentOrders.claimOrderWithTopup(order.id, phoneNumber);
        const claimTransactionId = result?.paymentTransaction?.id;
        if (!claimTransactionId) {
          throw new Error(
            t('messages.orderClaimWithTopupError', 'Failed to claim order with topup')
          );
        }
        setShowClaimDialog(false);
        onActionComplete?.();
        navigate(
          buildClaimAwaitingPaymentTo({
            orderId: order.id,
            orderNumber: order.order_number,
            phoneE164: result?.phoneNumber || phoneNumber || '',
            claimTransactionId,
          })
        );
      } catch (error: any) {
        setClaimError(
          error.message ||
            t(
              'messages.orderClaimWithTopupError',
              'Failed to claim order with topup'
            )
        );
      } finally {
        setLoading(false);
      }
    });
  };

  const handleCloseClaimDialog = () => {
    setShowClaimDialog(false);
    setClaimError(undefined);
  };

  const handleDrop = async () => {
    if (!profile?.id) {
      onShowNotification?.(
        t('messages.agentProfileNotFound', 'Agent profile not found'),
        'error'
      );
      return;
    }

    await runExclusiveAction(async () => {
      setLoading(true);
      try {
        const result = await agentOrders.dropOrder(order.id);
        onShowNotification?.(
          t(
            'messages.orderDropSuccess',
            `Order ${result.order_number} dropped successfully`
          ),
          'success'
        );
        onActionComplete?.();
      } catch (error: any) {
        onShowNotification?.(
          error.message || t('messages.orderDropError', 'Failed to drop order'),
          'error'
        );
      } finally {
        setLoading(false);
      }
    });
  };

  const handleStatusUpdateDirect = async (newStatus: string) => {
    if (!profile?.id) {
      onShowNotification?.(
        t('messages.agentProfileNotFound', 'Agent profile not found'),
        'error'
      );
      return;
    }

    await runExclusiveAction(async () => {
      setLoading(true);
      try {
        await agentOrders.updateOrderStatusAction(order.id, newStatus);
        const statusLabels: Record<string, string> = {
          out_for_delivery: t(
            'orderActions.markAsOutForDelivery',
            'Mark as Out for Delivery'
          ),
          delivered: t('orderActions.markAsDelivered', 'Mark as Delivered'),
        };
        onShowNotification?.(
          t(
            'messages.orderStatusUpdated',
            `Order status updated to ${statusLabels[newStatus] || newStatus}`
          ),
          'success'
        );
        onActionComplete?.();
      } catch (error: any) {
        onShowNotification?.(
          error.message ||
            t('messages.orderStatusUpdateError', 'Failed to update order status'),
          'error'
        );
      } finally {
        setLoading(false);
      }
    });
  };

  const handleStatusUpdate = async (newStatus: string) => {
    if (!profile?.id) {
      onShowNotification?.(
        t('messages.agentProfileNotFound', 'Agent profile not found'),
        'error'
      );
      return;
    }

    // Special handling for failed status - show failure reason dialog
    if (newStatus === 'failed') {
      setShowFailDeliveryDialog(true);
      return;
    }

    // Direct update for out_for_delivery only (delivered is replaced by complete-delivery with PIN)
    if (newStatus === 'out_for_delivery') {
      await handleStatusUpdateDirect(newStatus);
      return;
    }

    // Set up confirmation modal for other statuses
    const statusLabels: Record<string, string> = {
      in_transit: t('orderActions.markAsInTransit', 'Mark as In Transit'),
      out_for_delivery: t(
        'orderActions.markAsOutForDelivery',
        'Mark as Out for Delivery'
      ),
      delivered: t('orderActions.markAsDelivered', 'Mark as Delivered'),
      failed: t('orderActions.markAsFailed', 'Mark as Failed'),
    };

    const statusColors: Record<
      string,
      'primary' | 'secondary' | 'success' | 'error' | 'info' | 'warning'
    > = {
      in_transit: 'primary',
      out_for_delivery: 'secondary',
      delivered: 'success',
      failed: 'error',
    };

    setPendingAction({
      action: newStatus,
      label: statusLabels[newStatus] || newStatus,
      color: statusColors[newStatus] || 'primary',
    });
    setConfirmationOpen(true);
  };

  const handleSubmitCashException = async () => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setLoading(true);
    try {
      await backendOrders.markPaidInCashException(order.id, cashExceptionNotes);
      setShowCashExceptionDialog(false);
      setCashExceptionNotes('');
      onShowNotification?.(
        t(
          'orderActions.cashExceptionRecorded',
          'Cash exception recorded. Business reconciliation required.'
        ),
        'warning'
      );
      onActionComplete?.();
    } catch (error: any) {
      onShowNotification?.(
        error?.message ||
          t(
            'orderActions.cashExceptionFailed',
            'Failed to record cash exception'
          ),
        'error'
      );
    } finally {
      setLoading(false);
      actionInFlightRef.current = false;
    }
  };

  const handleConfirmStatusUpdate = async () => {
    if (!pendingAction || !profile?.id) return;

    await runExclusiveAction(async () => {
      setLoading(true);
      try {
        await agentOrders.updateOrderStatusAction(
          order.id,
          pendingAction.action
        );
        onShowNotification?.(
          t(
            'messages.orderStatusUpdated',
            `Order status updated to ${pendingAction.label}`
          ),
          'success'
        );
        onActionComplete?.();
      } catch (error: any) {
        onShowNotification?.(
          error.message ||
            t('messages.orderStatusUpdateError', 'Failed to update order status'),
          'error'
        );
      } finally {
        setLoading(false);
        setConfirmationOpen(false);
        setPendingAction(null);
      }
    });
  };

  const handleConfirmFailDelivery = async (
    failureReasonId: string,
    notes?: string
  ) => {
    if (!profile?.id) {
      throw new Error(
        String(t('messages.agentProfileNotFound', 'Agent profile not found'))
      );
    }
    if (actionInFlightRef.current) {
      throw new Error(String(t('agentDeliveryProblem.submitError')));
    }
    let failure: unknown = null;
    let reimbursement: DeliveryProblemReimbursement | undefined;
    await runExclusiveAction(async () => {
      setLoading(true);
      try {
        await agentOrders.updateOrderStatusAction(
          order.id,
          'failed',
          notes,
          failureReasonId,
          (value) => {
            reimbursement = value;
          }
        );
        if (!reimbursement) setShowFailDeliveryDialog(false);
        onShowNotification?.(
          reimbursement
            ? String(
                t(
                reimbursement.status === 'approved'
                  ? 'agentDeliveryProblem.approvedCredited'
                  : reimbursement.status === 'rejected'
                    ? 'agentDeliveryProblem.rejectedResult'
                    : 'agentDeliveryProblem.reimbursed', {
                  amount: formatCashAmount(
                    reimbursement.amount,
                    reimbursement.currency,
                    i18n?.language?.startsWith('fr') ?? false
                  ),
                })
              )
            : String(
                t(
                  'messages.orderStatusUpdated',
                  'Order marked as failed successfully'
                )
              ),
          'success'
        );
        onActionComplete?.();
      } catch (error: unknown) {
        failure = error;
      } finally {
        setLoading(false);
      }
    });
    if (failure) throw failure;
    return reimbursement;
  };

  const handleCancelStatusUpdate = () => {
    setConfirmationOpen(false);
    setPendingAction(null);
  };

  const openCompleteDeliverySheet = () => {
    if (!cashCopy.known) {
      onShowNotification?.(cashCopy.missingAmount, 'error');
      return;
    }
    setCompleteError(null);
    setCompleteNotice(null);
    setCompleteStep(
      isCompleteDeliveryDone(order as any)
        ? 'completed'
        : hasPendingDoorstepRequest(order as any)
          ? 'waiting'
          : 'choose'
    );
    setCompleteSheetOpen(true);
  };

  const confirmCashCollection = async () => {
    if (!cashDelivery || !cashCopy.known || !apiClient) return;
    await runExclusiveAction(async () => {
      setCompleteBusy(true);
      setCompleteError(null);
      setLoading(true);
      try {
        await apiClient.post('/orders/' + order.id + '/cash-delivery/collect-and-complete', {});
        completedShownForOrder.current = order.id;
        setCashConfirmedHere(true);
        setCompleteStep('completed');
        setCompleteSheetOpen(true);
        onActionComplete?.();
      } catch (error: any) {
        setCompleteError(
          (typeof error?.response?.data?.message === 'string' && error.response.data.message) ||
            error?.message ||
            cashCopy.error
        );
      } finally {
        setCompleteBusy(false);
        setLoading(false);
      }
    });
  };

  const sendCompleteDeliveryRequest = async (phoneOverride?: string): Promise<boolean> => {
    if (!cashDelivery || completeRequestInFlight.current) return false;
    if (!phoneOverride && !hasPendingDoorstepRequest(order as any) && !(order as any)?.client?.user?.phone_number?.trim()) {
      // No phone on the client's account: ask for the number to send the request to.
      setCompleteStep('otherPhone');
      return false;
    }
    completeRequestInFlight.current = true;
    setCompleteBusy(true);
    setCompleteError(null);
    setCompleteNotice(null);
    try {
      const res: any = await backendOrders.initiatePayAtDeliveryPayment(order.id, phoneOverride);
      const masked = typeof res?.phone_masked === 'string' ? res.phone_masked : null;
      if (masked) setRequestPhoneMasked(masked);
      else if (phoneOverride) setRequestPhoneMasked(maskDoorstepPhone(phoneOverride));
      sawPendingDoorstepRequest.current = true;
      if (res?.result === 'paid') {
        completedShownForOrder.current = order.id;
        setCompleteStep('completed');
      } else {
        if (completeStep === 'waiting') setCompleteNotice(completeCopy.resent);
        setCompleteStep('waiting');
      }
      onActionComplete?.();
      return true;
    } catch (error: any) {
      setCompleteError(error?.message || completeCopy.error);
      return false;
    } finally {
      completeRequestInFlight.current = false;
      setCompleteBusy(false);
    }
  };

  // The client paid the doorstep Mobile Money request: the backend completes the order and the
  // order subscription refreshes it, so "Delivery completed" shows without extra polling.
  const doorstepPendingNow = cashDelivery && hasPendingDoorstepRequest(order as any);
  const doorstepDoneNow = cashDelivery && isCompleteDeliveryDone(order as any);
  useEffect(() => {
    if (!cashDelivery) return;
    if (doorstepPendingNow) sawPendingDoorstepRequest.current = true;
    if (
      doorstepDoneNow &&
      sawPendingDoorstepRequest.current &&
      completedShownForOrder.current !== order.id
    ) {
      completedShownForOrder.current = order.id;
      setCashConfirmedHere(false);
      setCompleteStep('completed');
      setCompleteSheetOpen(true);
    } else if (doorstepDoneNow && completeSheetOpen && completeStep === 'waiting') {
      setCompleteStep('completed');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cashDelivery, doorstepPendingNow, doorstepDoneNow, order.id]);

  const handleMarkDelivered = async () => {
    if (cashDelivery) {
      openCompleteDeliverySheet();
      return;
    }
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setLoading(true);
    try {
      const latest = (await refetchConfirm()) ?? confirmState;
      if (latest?.usesLegacyPin === true) {
        setShowCompleteDeliveryDialog(true);
        return;
      }
      await backendOrders.markDelivered(order.id);
      onShowNotification?.(
        t('orders.clientConfirm.agentWaiting', 'Waiting for the client to confirm'),
        'success'
      );
      onActionComplete?.();
    } catch (error: any) {
      onShowNotification?.(
        error?.message || t('messages.orderStatusUpdateError', 'Failed to update order status'),
        'error'
      );
    } finally {
      setLoading(false);
      actionInFlightRef.current = false;
    }
  };

  const handleFallbackSubmit = async (photos: DeliveryProofPhotoInput[]) => {
    if (cashDelivery) {
      setShowFallbackDialog(false);
      openCompleteDeliverySheet();
      return;
    }
    if (photos.length < 1) return;
    setLoading(true);
    setFallbackError(null);
    try {
      await backendOrders.clientCouldNotConfirm(order.id, photos);
      setShowFallbackDialog(false);
      await refetchConfirm();
      onShowNotification?.(
        t('orders.clientConfirm.agentFallbackDone', {
          defaultValue:
            'Submitted. Order completes automatically in {{h}}h unless the client reports a problem.',
          h: confirmState?.autoCompleteHours ?? 2,
        }),
        'success'
      );
      onActionComplete?.();
    } catch (error: any) {
      setFallbackError(error?.message || t('common.genericError', 'Something went wrong.'));
    } finally {
      setLoading(false);
    }
  };

  const getAvailableActions = () => {
    const actions = [];

    switch (order.current_status) {
      case 'ready_for_pickup':
        actions.push({
          label: ordersCanClaim
            ? t('orderActions.claimOrder', 'Claim Order')
            : t('agent.openOrders.completeSetupToClaim', 'Complete setup to claim'),
          action: handleClaim,
          color: 'primary' as const,
          icon: <CheckCircle />,
          disabled: profile?.agent?.status === 'suspended',
          tooltip:
            profile?.agent?.status === 'suspended'
              ? t(
                  'agent.suspendedCannotClaim',
                  'Your account is suspended. You cannot claim orders. Contact support.'
                )
              : !ordersCanClaim
                ? t(
                    'agent.openOrders.previewBanner',
                    'These deliveries are available in your country. Complete verification to claim them.'
                  )
                : undefined,
          isClaim: true,
        });
        break;

      case 'assigned_to_agent': {
        const waitingForClientPay = isUnpaidPayAfterAgentAssignedOrder(order);
        actions.push({
          label: waitingForClientPay
            ? t('orderActions.waitingForClientPayment', 'Waiting for client payment')
            : t('orderActions.pickUp', 'Pick Up'),
          action: handlePickUp,
          color: 'success' as const,
          icon: <CheckCircle />,
          disabled: waitingForClientPay,
        });
        actions.push({
          label: t('orderActions.dropOrder', 'Drop Order'),
          action: handleDrop,
          color: 'error' as const,
          icon: <Cancel />,
        });
        break;
      }

      case 'picked_up':
        // Only show "Mark as In Transit" if feature flag is enabled
        if (APP_FEATURES.AGENT_MARK_AS_IN_TRANSIT) {
          actions.push({
            label: t('orderActions.markAsInTransit', 'Mark as In Transit'),
            action: () => handleStatusUpdate('in_transit'),
            color: 'primary' as const,
            icon: <LocalShipping />,
          });
        }
        actions.push({
          label: t(
            'orderActions.markAsOutForDelivery',
            'Mark as Out for Delivery'
          ),
          action: () => handleStatusUpdate('out_for_delivery'),
          color: 'secondary' as const,
          icon: <LocalShipping />,
        });
        break;

      case 'in_transit':
        actions.push({
          label: t(
            'orderActions.markAsOutForDelivery',
            'Mark as Out for Delivery'
          ),
          action: () => handleStatusUpdate('out_for_delivery'),
          color: 'secondary' as const,
          icon: <LocalShipping />,
        });
        break;

      case 'out_for_delivery':
        if (cashDelivery) {
          actions.push({
            label: completeCopy.button,
            action: openCompleteDeliverySheet,
            color: 'success' as const,
            icon: <CheckCircle />,
            isCashCollection: true,
          });
        } else if (orderNeedsPayAtDeliveryAgentActions(order)) {
          actions.push({
            label: t('orderActions.requestPayment', 'Request payment'),
            action: () => setShowRequestPaymentDialog(true),
            color: 'success' as const,
            icon: <CheckCircle />,
          });
          if (!hasCashExceptionBlockingDeposit(order)) {
            actions.push({
              label: t('orderActions.markPaidInCash', 'Mark paid in cash'),
              action: () => setShowCashExceptionDialog(true),
              color: 'warning' as const,
              icon: <Cancel />,
            });
          }
        } else {
          actions.push({
            label: t('agent.orders.detail.markDelivered', 'Mark as delivered'),
            action: () => void handleMarkDelivered(),
            color: 'success' as const,
            icon: <CheckCircle />,
          });
        }
        if (
          order.payment_method !== 'cash_at_delivery' ||
          order.payment_status !== 'paid'
        ) {
          actions.push({
            label: t('agentDeliveryProblem.action', 'Report a problem'),
            action: () => handleStatusUpdate('failed'),
            color: 'inherit' as const,
            icon: null,
            isReportProblem: true,
          });
        }
        break;

      case 'awaiting_client_confirmation':
        if (cashDelivery) {
          actions.push({
            label: completeCopy.button,
            action: openCompleteDeliverySheet,
            color: 'success' as const,
            icon: <CheckCircle />,
            isCashCollection: true,
          });
        } else if (primaryCta === 'clientCouldNotConfirm') {
          actions.push({
            label: t('orders.clientConfirm.agentFallbackCta', "Client couldn't confirm"),
            action: () => {
              setFallbackError(null);
              setShowFallbackDialog(true);
            },
            color: 'success' as const,
            icon: <CheckCircle />,
          });
        }
        break;

      default:
        // No actions available for other statuses
        break;
    }

    return actions;
  };

  const availableActions = getAvailableActions();

  const showWaiting =
    (!cashDelivery && order.current_status === 'awaiting_client_confirmation') ||
    order.current_status === 'pending_auto_complete';
  const payAtDeliveryPaid =
    order.payment_timing === 'pay_at_delivery' &&
    (order.payment_status === 'paid' || order.payment_status === 'authorized');

  if (availableActions.length === 0 && !showWaiting && !(cashDelivery && completeSheetOpen)) {
    return null;
  }

  return (
    <>
      {showWaiting && confirmState ? (
        <AgentWaitingForClient
          state={confirmState}
          payAtDeliveryPaid={payAtDeliveryPaid}
        />
      ) : null}
      <Box
        sx={{
          display: 'flex',
          gap: mobileView ? 1 : 2,
          flexDirection: mobileView ? 'column' : 'row',
          flexWrap: mobileView ? 'nowrap' : 'wrap',
          justifyContent: mobileView ? 'stretch' : 'flex-end',
        }}
      >
        {availableActions.map((action, index) => {
          const isClaimAction = (action as any).isClaim;
          const button = (
            <Button
              key={index}
              type="button"
              variant={(action as any).isReportProblem ? 'text' : (action as any).isSecondaryCashDelivery ? 'outlined' : mobileView ? 'contained' : isClaimAction || (action as any).isCashCollection ? 'contained' : 'outlined'}
              color={action.color}
              onClick={action.action}
              disabled={loading || action.disabled}
              startIcon={(action as any).isReportProblem ? undefined : loading ? <CircularProgress size={16} /> : action.icon}
              size={mobileView ? 'large' : isClaimAction ? 'large' : 'medium'}
              fullWidth={mobileView}
              sx={(action as any).isReportProblem ? {
                flexBasis: '100%',
                alignSelf: 'center',
                color: 'text.secondary',
                textTransform: 'none',
                boxShadow: 'none',
              } : {
                minWidth: mobileView ? 'auto' : isClaimAction ? 180 : 120,
                fontSize: mobileView
                  ? '0.9rem'
                  : isClaimAction
                  ? '1rem'
                  : '0.875rem',
                fontWeight: isClaimAction ? 700 : 500,
                py: mobileView ? 1.5 : isClaimAction ? 1.5 : 1,
                px: mobileView ? 2 : isClaimAction ? 3 : 2,
                boxShadow: mobileView
                  ? isClaimAction
                    ? '0 4px 14px 0 rgba(25, 118, 210, 0.39)'
                    : '0 2px 8px 0 rgba(0, 0, 0, 0.15)'
                  : isClaimAction
                  ? '0 4px 14px 0 rgba(25, 118, 210, 0.39)'
                  : 'none',
                '&:hover': isClaimAction
                  ? {
                      boxShadow: mobileView
                        ? '0 6px 20px 0 rgba(25, 118, 210, 0.5)'
                        : '0 6px 20px 0 rgba(25, 118, 210, 0.5)',
                      transform: 'translateY(-2px)',
                    }
                  : mobileView
                  ? {
                      boxShadow: '0 4px 12px 0 rgba(0, 0, 0, 0.2)',
                      transform: 'translateY(-1px)',
                    }
                  : {},
                transition: 'all 0.3s ease-in-out',
              }}
            >
              {action.label}
            </Button>
          );

          return (action as any).tooltip ? (
            <Tooltip key={index} title={(action as any).tooltip}>
              <span>{button}</span>
            </Tooltip>
          ) : (
            button
          );
        })}
      </Box>

      <ClaimOrderDialog
        open={showClaimDialog}
        onClose={handleCloseClaimDialog}
        onConfirm={handleClaimWithTopup}
        order={order}
        userPhoneNumber={claimPhone}
        loading={loading}
        error={claimError}
      />

      {cashDelivery ? (
        <CompleteDeliverySheet
          open={completeSheetOpen}
          order={order as any}
          language={i18n?.language}
          step={completeStep}
          mobileMoneyAvailable={canRequestCashDeliveryMobileMoney(order)}
          requestPhoneMasked={requestPhoneMasked}
          busy={completeBusy}
          error={completeError}
          notice={completeNotice}
          cashConfirmedHere={cashConfirmedHere}
          onStepChange={(next) => {
            setCompleteError(null);
            setCompleteNotice(null);
            setCompleteStep(next);
          }}
          onClose={() => {
            setCompleteSheetOpen(false);
            setCompleteNotice(null);
          }}
          onConfirmCash={() => confirmCashCollection()}
          onSendRequest={sendCompleteDeliveryRequest}
          onBackToOrders={() => {
            setCompleteSheetOpen(false);
            navigate(-1);
          }}
        />
      ) : null}

      <ConfirmationModal
        open={showClaimConfirmation}
        title={t('orders.confirmClaimOrder', 'Confirm Claim Order')}
        message={t(
          'orders.confirmClaimOrderMessage',
          'Are you sure you want to claim order #{{orderNumber}}?',
          { orderNumber: order.order_number }
        )}
        confirmText={t('orderActions.claimOrder', 'Claim Order')}
        cancelText={t('common.cancel', 'Cancel')}
        onConfirm={handleConfirmClaim}
        onCancel={() => setShowClaimConfirmation(false)}
        confirmColor="primary"
        loading={loading}
        additionalContent={
          claimHoldAmount > 0 ||
          order.delivery_commission !== undefined ? (
            <Alert severity="info" sx={{ mt: 2 }}>
              <Stack spacing={0.75}>
                {order.delivery_commission !== undefined && (
                  <Typography variant="body2">
                    <strong>
                      {t('orders.deliveryCommission', 'Delivery commission')}:
                    </strong>{' '}
                    {formatCurrency(
                      order.delivery_commission,
                      order.currency
                    )}
                  </Typography>
                )}
                {claimHoldAmount > 0 && (
                    <Typography variant="body2">
                      {t(
                        'orders.claimOrderHoldAmountInfo',
                        'Please note: {{holdAmount}} will be withheld from your account as a guarantee. This amount will be released upon successful delivery.',
                        {
                          holdAmount: formatCurrency(
                            claimHoldAmount,
                            order.currency
                          ),
                        }
                      )}
                    </Typography>
                  )}
              </Stack>
            </Alert>
          ) : undefined
        }
      />

      <ConfirmationModal
        open={confirmationOpen}
        title={t('orders.confirmStatusChange', 'Confirm Status Change')}
        message={
          pendingAction
            ? t('orders.confirmStatusChangeMessage', {
                orderNumber: order.order_number,
                newStatus: pendingAction.label,
              })
            : ''
        }
        confirmText={t('common.confirm', 'Confirm')}
        cancelText={t('common.cancel', 'Cancel')}
        onConfirm={handleConfirmStatusUpdate}
        onCancel={handleCancelStatusUpdate}
        confirmColor={pendingAction?.color || 'primary'}
        loading={loading}
      />

      <MarkDeliveryAsFailedDialog
        open={showFailDeliveryDialog}
        order={order}
        onClose={() => setShowFailDeliveryDialog(false)}
        onConfirm={handleConfirmFailDelivery}
        loading={loading}
      />

      {usesLegacyPin || showCompleteDeliveryDialog ? (
        <CompleteDeliveryDialog
          open={showCompleteDeliveryDialog}
          onClose={() => setShowCompleteDeliveryDialog(false)}
          orderId={order.id}
          orderNumber={order.order_number}
          onSuccess={() => {
            onShowNotification?.(
              t('messages.orderCompleted', 'Order completed successfully'),
              'success'
            );
            onActionComplete?.();
          }}
        />
      ) : null}

      <ClientCouldNotConfirmDialog
        open={showFallbackDialog}
        orderId={order.id}
        submitting={loading}
        errorText={fallbackError}
        onClose={() => setShowFallbackDialog(false)}
        onSubmit={(photos) => void handleFallbackSubmit(photos)}
      />

      <RequestPayAtDeliveryPaymentDialog
        open={showRequestPaymentDialog}
        order={order}
        onClose={() => setShowRequestPaymentDialog(false)}
        onSuccess={() => {
          onShowNotification?.(
            t(
              'orderActions.payAtDeliveryPaymentInitiated',
              'Payment request sent to the client'
            ),
            'success'
          );
          onActionComplete?.();
        }}
      />

      <Dialog
        open={showCashExceptionDialog}
        onClose={() => setShowCashExceptionDialog(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {t('orderActions.cashExceptionTitle', 'Cash exception')}
        </DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2 }}>
            <Typography variant="body2">
              {t(
                'orderActions.cashExceptionWarning',
                'Use this only if the client cannot complete mobile payment at delivery. The business will need to reconcile this manually.'
              )}
            </Typography>
          </Alert>
          <TextField
            fullWidth
            multiline
            minRows={3}
            label={t('orderActions.cashExceptionNotes', 'Notes (optional)')}
            value={cashExceptionNotes}
            onChange={(e) => setCashExceptionNotes(e.target.value)}
            disabled={loading}
          />
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setShowCashExceptionDialog(false)}
            disabled={loading}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="contained"
            color="warning"
            onClick={handleSubmitCashException}
            disabled={loading}
          >
            {t('orderActions.markPaidInCash', 'Mark paid in cash')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default AgentActions;
