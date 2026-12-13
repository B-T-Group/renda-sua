import { formatMoney } from '../../utils/money';
import { businessOrderItemsAmount } from '../../utils/businessOrderAmount';
import { Alert, Box, Button } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderData } from '../../hooks/useOrderById';
import {
  canCancelDueToPendingPayment,
  formatTimeRemaining,
  getTimeRemainingForCancellation,
} from '../../utils/orderUtils';
import { PickupSlaBanner } from './PickupSlaBanner';

interface BusinessOrderAlertsProps {
  order: OrderData;
  onCancelOrder?: (orderId: string) => void;
  onOrderUpdated?: () => void;
}

const BusinessOrderAlerts: React.FC<BusinessOrderAlertsProps> = ({
  order,
  onCancelOrder,
  onOrderUpdated,
}) => {
  const { t } = useTranslation();

  const formatCurrency = (amount: number) => {
    return formatMoney(amount, order.order_items[0].item.currency || 'XAF');
  };

  const getExpectedRevenue = () => {
    // Business view: item amount only, never the client's service fee or commission.
    return businessOrderItemsAmount(order);
  };

  const getAlertsForStatus = () => {
    const alerts: Array<{
      severity: 'error' | 'warning' | 'info' | 'success';
      message: string;
      action?: React.ReactNode;
    }> = [];
    const revenue = getExpectedRevenue();

    switch (order.current_status) {
      case 'pending':
        if ((order as any).acceptance_state === 'scheduled') {
          const activatesAt = (order as any).acceptance_activates_at as
            | string
            | null
            | undefined;
          alerts.push({
            severity: 'info' as const,
            message: activatesAt
              ? t(
                  'business.orders.scheduledNotice',
                  'Confirm by {{when}} to keep this order worth {{revenue}} on track. You can confirm earlier.',
                  {
                    revenue: formatCurrency(revenue),
                    when: new Date(activatesAt).toLocaleString(undefined, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                  }
                )
              : t(
                  'business.orders.scheduledNoticeEarly',
                  'Confirm this order worth {{revenue}} to keep it on track.',
                  { revenue: formatCurrency(revenue) }
                ),
          });
        } else {
          alerts.push({
            severity: 'warning' as const,
            message: t(
              'business.orders.pendingNotice',
              '💰 New order worth {{revenue}}! Customer is waiting for confirmation. Confirm quickly to ensure customer satisfaction and secure this sale.',
              { revenue: formatCurrency(revenue) }
            ),
          });
        }
        break;

      case 'confirmed':
        alerts.push({
          severity: 'success' as const,
          message: t(
            'business.orders.confirmedNotice',
            '✅ Order confirmed! Begin preparation immediately. Quality preparation ensures customer satisfaction and positive reviews.'
          ),
        });
        break;

      case 'preparing':
        alerts.push({
          severity: 'warning' as const,
          message: t(
            'business.orders.preparingNotice',
            '👨‍🍳 Preparation in progress. Complete carefully, then tap Ready to notify available agents.'
          ),
        });
        break;

      case 'ready_for_pickup':
        if (order.assigned_agent_id) {
          alerts.push({
            severity: 'success' as const,
            message: t(
              'business.orders.agentAssigned',
              '🚚 Great! An agent has claimed this order and will arrive soon. Have the order ready for quick handoff.'
            ),
          });
        } else {
          alerts.push({
            severity: 'info' as const,
            message: t(
              'business.orders.waitingForAgent',
              '📦 Order ready for pickup! Waiting for an agent to claim this delivery. Keep the order prepared and ready.'
            ),
          });
        }
        break;

      case 'assigned_to_agent':
        alerts.push({
          severity: 'info' as const,
          message: t(
            'business.orders.assignedToAgentNotice',
            'An agent has been assigned to collect this order from your location.'
          ),
        });
        break;

      case 'picked_up':
        alerts.push({
          severity: 'success' as const,
          message: t(
            'business.orders.pickedUpNotice',
            'Order has been picked up by the agent and is being delivered to the customer.'
          ),
        });
        break;

      case 'in_transit':
        alerts.push({
          severity: 'info' as const,
          message: t(
            'business.orders.inTransitNotice',
            'Order is in transit to the customer.'
          ),
        });
        break;

      case 'out_for_delivery':
        alerts.push({
          severity: 'info' as const,
          message: t(
            'business.orders.outForDeliveryNotice',
            'Order is out for delivery to the customer.'
          ),
        });
        break;

      case 'delivered':
        alerts.push({
          severity: 'success' as const,
          message: t(
            'business.orders.deliveredNotice',
            '🎉 Order delivered successfully! Customer received their {{revenue}} order. Excellent service provided!',
            { revenue: formatCurrency(revenue) }
          ),
        });
        break;

      case 'failed':
        alerts.push({
          severity: 'error' as const,
          message: t(
            'business.orders.failedNotice',
            '🚨 Delivery failed! This impacts customer satisfaction and your {{revenue}} revenue. Contact support immediately to resolve and potentially reassign to another agent.',
            { revenue: formatCurrency(revenue) }
          ),
        });
        break;

      case 'cancelled':
        alerts.push({
          severity: 'error' as const,
          message: t(
            'business.orders.cancelledNotice',
            '❌ Order cancelled. Potential revenue of {{revenue}} lost. Review cancellation reason and process refund if payment was received.',
            { revenue: formatCurrency(revenue) }
          ),
        });
        break;

      case 'refunded':
        alerts.push({
          severity: 'info' as const,
          message: t(
            'business.orders.refundedNotice',
            'Order has been refunded to the customer.'
          ),
        });
        break;

      case 'complete':
        alerts.push({
          severity: 'success' as const,
          message: t(
            'business.orders.completeNotice',
            'Order is complete. Thank you for using our platform!'
          ),
        });
        break;

      default:
        // No specific alerts for unknown statuses
        break;
    }

    // Add payment-related alerts - only for orders in pending_payment status
    if (
      order.current_status === 'pending_payment' &&
      order.payment_status === 'pending' &&
      !['cancelled', 'refunded'].includes(order.current_status)
    ) {
      const canCancel = canCancelDueToPendingPayment(order);
      const timeRemaining = getTimeRemainingForCancellation(order);

      if (canCancel) {
        alerts.push({
          severity: 'error' as const,
          message: t(
            'business.orders.paymentPendingCancellable',
            'Customer payment has been pending for over 1 hour. You can now cancel this order to free up inventory.'
          ),
          action: onCancelOrder ? (
            <Button
              size="small"
              color="error"
              variant="outlined"
              onClick={() => onCancelOrder(order.id)}
              sx={{ ml: 2 }}
            >
              {t('orders.actions.cancel', 'Cancel Order')}
            </Button>
          ) : undefined,
        });
      } else {
        alerts.push({
          severity: 'warning' as const,
          message: t(
            'business.orders.paymentPendingNotice',
            `Customer payment is still pending. ${formatTimeRemaining(
              timeRemaining
            )} before you can cancel this order.`
          ),
        });
      }
    }

    // Add special instructions alert if present
    if (
      order.special_instructions &&
      ['pending', 'confirmed', 'preparing'].includes(order.current_status)
    ) {
      alerts.push({
        severity: 'info' as const,
        message: t(
          'business.orders.specialInstructionsNotice',
          `📝 Special instructions: "${order.special_instructions}". Follow these carefully to ensure customer satisfaction.`
        ),
      });
    }

    // Add high-value order alert
    if (
      revenue > 100 &&
      ['pending', 'confirmed', 'preparing'].includes(order.current_status)
    ) {
      alerts.push({
        severity: 'info' as const,
        message: t(
          'business.orders.highValueOrder',
          '💎 High-value order! Extra care recommended. Ensure quality preparation to maintain premium service standards.'
        ),
      });
    }

    return alerts;
  };

  const alerts = getAlertsForStatus();
  const showPickupBanner =
    order.current_status === 'assigned_to_agent' &&
    !!(order as OrderData & { pickup_state?: string }).pickup_state;

  if (alerts.length === 0 && !showPickupBanner) {
    return null;
  }

  return (
    <Box sx={{ mb: 2 }}>
      {showPickupBanner && (
        <PickupSlaBanner
          orderId={order.id}
          pickupState={(order as any).pickup_state}
          pickupDueAt={(order as any).pickup_due_at}
          pickupPausedAt={(order as any).pickup_paused_at}
          showMerchantAction
          onUpdated={onOrderUpdated}
        />
      )}
      {alerts.map((alert, index) => (
        <Alert
          key={index}
          severity={alert.severity}
          variant="outlined"
          action={alert.action}
          sx={{ mb: index < alerts.length - 1 ? 1 : 0 }}
        >
          {alert.message}
        </Alert>
      ))}
    </Box>
  );
};

export default BusinessOrderAlerts;
