import { formatMoney } from '../../utils/money';
import { NotificationsActive } from '@mui/icons-material';
import { Alert, Box } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderData } from '../../hooks/useOrderById';
import { resolvePickupReadyCopyMode } from '../../utils/cookedFoodOrder';

interface ClientOrderAlertsProps {
  order: OrderData;
}

const ClientOrderAlerts: React.FC<ClientOrderAlertsProps> = ({ order }) => {
  const { t } = useTranslation();

  const formatCurrency = (amount: number) => {
    return formatMoney(amount, order.currency || 'USD');
  };

  const getOrderTotal = (): number => {
    const fromTotal = order.total_amount;
    if (typeof fromTotal === 'number' && fromTotal > 0) return fromTotal;
    const subtotal = order.subtotal ?? 0;
    const base = order.base_delivery_fee ?? 0;
    const perKm = order.per_km_delivery_fee ?? 0;
    return subtotal + base + perKm;
  };

  const getAlertsForStatus = () => {
    const alerts: Array<{
      severity: 'success' | 'info' | 'warning' | 'error';
      message: string;
      /** Gold "you're up" banner: the Complete order button is live. */
      gold?: boolean;
    }> = [];
    const orderTotal = getOrderTotal();
    const isPayAtDelivery = order.payment_timing === 'pay_at_delivery';

    switch (order.current_status) {
      case 'pending':
        alerts.push({
          severity: 'info' as const,
          message: t('client.orders.pendingNotice', {
            orderTotal: formatCurrency(orderTotal),
            defaultValue:
              "You'll be notified once the store confirms your {{orderTotal}} order (they have up to 45 minutes).",
          }),
        });
        if (isPayAtDelivery) {
          alerts.push({
            severity: 'info' as const,
            message:
              (order as any).payment_method === 'cash_at_delivery'
                ? t(
                    'orders.doorstepPayment.pendingInfo',
                    'You chose Pay on delivery. Pay the delivery agent when your order arrives.'
                  )
                : t(
                    'client.orders.payAtDelivery.pendingInfo',
                    'You chose pay at delivery. When the agent arrives, they will send a mobile payment request. Approve it on your phone.'
                  ),
          });
        }
        break;

      case 'confirmed':
        alerts.push({
          severity: 'success' as const,
          message: t(
            'client.orders.confirmedNotice',
            `✅ Great news! Your order has been confirmed and preparation has begun. You'll receive updates as it progresses.`
          ),
        });
        break;

      case 'preparing':
        alerts.push({
          severity: 'info' as const,
          message: t(
            'client.orders.preparingNotice',
            "👨‍🍳 Your order is being carefully prepared. Quality takes time - we'll notify you when it's ready for pickup!"
          ),
        });
        break;

      case 'ready_for_pickup':
        if (order.fulfillment_method === 'pickup') {
          const readyMode = resolvePickupReadyCopyMode(order);
          if (readyMode === 'cash_at_pickup') {
            alerts.push({
              severity: 'success' as const,
              message: t(
                'client.orders.storeReadyCashAtPickup',
                'When you arrive, pay the store in cash when you collect your order. The store will complete the order.'
              ),
            });
          } else if (readyMode === 'pay_at_pickup') {
            alerts.push({
              severity: 'success' as const,
              message: t(
                'client.orders.storeReadyPayAtPickup',
                'When you arrive, tap Pay and approve the mobile money request on your phone. The store will see the payment, then you can collect your order.'
              ),
            });
          } else if (readyMode === 'complete_paid') {
            alerts.push({
              severity: 'success' as const,
              gold: true,
              message: t(
                'client.orders.storeReadyCompletePaid',
                'When you arrive, collect your order, then tap Complete order once you have it.'
              ),
            });
          } else {
            alerts.push({
              severity: 'success' as const,
              gold: true,
              message: t(
                'client.orders.storeReadyCompletePaid',
                'When you arrive, collect your order, then tap Complete order once you have it.'
              ),
            });
          }
        } else if (order.assigned_agent_id) {
          alerts.push({
            severity: 'success' as const,
            message: t(
              'client.orders.agentAssigned',
              '🚚 Excellent! An agent has claimed your order and will pick it up shortly. Your delivery is now in progress!'
            ),
          });
        } else {
          alerts.push({
            severity: 'warning' as const,
            message: t(
              'client.orders.readyForPickupNotice',
              "📦 Your order is ready! We're finding the perfect agent to deliver it to you. This usually takes just a few minutes."
            ),
          });
        }
        break;

      case 'assigned_to_agent':
        alerts.push({
          severity: 'info' as const,
          message: t(
            'client.orders.assignedToAgentNotice',
            'An agent has been assigned to your order and will pick it up soon.'
          ),
        });
        break;

      case 'picked_up':
        alerts.push({
          severity: 'success' as const,
          message: t(
            'client.orders.pickedUpNotice',
            '🏃‍♂️ Your order is on the move! Our agent has picked it up and is heading your way. Get ready to enjoy your purchase!'
          ),
        });
        break;

      case 'in_transit':
        alerts.push({
          severity: 'warning' as const,
          message: t(
            'client.orders.inTransitNotice',
            "🚗 Your order is on its way! The agent will contact you when they're nearby. Please keep your phone handy."
          ),
        });
        break;

      case 'out_for_delivery':
        alerts.push({
          severity: 'warning' as const,
          message: t(
            'client.orders.outForDeliveryNotice',
            '🚪 Almost there! Your order is out for delivery. Please be available at your delivery address - our agent will arrive soon!'
          ),
        });
        if (isPayAtDelivery && order.payment_status === 'pending' && (order as any).payment_method !== 'cash_at_delivery') {
          alerts.push({
            severity: 'warning' as const,
            message: t(
              'client.orders.payAtDelivery.outForDeliveryPaymentPending',
              'The agent will send a payment request when they arrive. Approve it on your phone, then confirm receipt in the app.'
            ),
          });
        }
        break;

      case 'delivered':
        alerts.push({
          severity: 'success' as const,
          message: t('client.orders.deliveredNotice', {
            orderTotal: formatCurrency(orderTotal),
            defaultValue:
              '🎉 Delivered! Your {{orderTotal}} order has arrived safely. We hope you love it! Thank you for choosing our service.',
          }),
        });
        break;

      case 'cancelled':
        alerts.push({
          severity: 'error' as const,
          message: t('client.orders.cancelledNotice', {
            orderTotal: formatCurrency(orderTotal),
            defaultValue:
              '❌ Your order has been cancelled. Any payment of {{orderTotal}} is refunded immediately to your Rendasua account. Tap your account balance in the header, then Withdraw, to access it. Contact support if you have questions.',
          }),
        });
        break;

      case 'failed':
        alerts.push({
          severity: 'error' as const,
          message: t(
            'client.orders.failedNotice',
            "🚨 Delivery failed! Don't worry - we're working to resolve this immediately. You may receive a new delivery agent or a full refund. We'll keep you updated!"
          ),
        });
        break;

      case 'refunded':
        alerts.push({
          severity: 'info' as const,
          message: t('client.orders.refundedNotice', {
            orderTotal: formatCurrency(orderTotal),
            defaultValue:
              '💰 Your {{orderTotal}} refund has been processed and should appear in your account within 3-5 business days. Thank you for your patience.',
          }),
        });
        break;

      case 'complete':
        alerts.push({
          severity: 'success' as const,
          message: t(
            'client.orders.completeNotice',
            '✅ Order complete! We hope you enjoyed your purchase. Please consider leaving a review to help other customers!'
          ),
        });
        break;

      default:
        // No specific alerts for unknown statuses
        break;
    }

    // Add payment-related alerts - only show when delivered
    if (
      order.payment_status === 'pending' &&
      order.current_status === 'delivered'
    ) {
      alerts.push({
        severity: 'warning' as const,
        message: t(
          'client.orders.paymentPendingNotice',
          'Payment is still pending for this order. Please ensure payment is completed.'
        ),
      });
    }

    if (order.reconciliation_status === 'pending_manual_reconciliation') {
      alerts.push({
        severity: 'warning' as const,
        message: t(
          'client.orders.reconciliationPending',
          'This order was completed with a payment exception. The business will reconcile it manually.'
        ),
      });
    }

    return alerts;
  };

  const alerts = getAlertsForStatus();

  if (alerts.length === 0) {
    return null;
  }

  return (
    <Box sx={{ mb: 2 }}>
      {alerts.map((alert, index) => (
        <Alert
          key={index}
          severity={alert.severity}
          variant="outlined"
          data-testid={alert.gold ? 'complete-order-banner' : undefined}
          icon={alert.gold ? <NotificationsActive fontSize="inherit" /> : undefined}
          sx={[
            { mb: index < alerts.length - 1 ? 1 : 0 },
            alert.gold ? {
              bgcolor: 'accent.tint',
              borderColor: 'accent.main',
              borderWidth: 1.5,
              color: 'accent.text',
              fontWeight: 700,
              '& .MuiAlert-icon': { color: 'accent.text' },
            } : {},
          ]}
        >
          {alert.message}
        </Alert>
      ))}
    </Box>
  );
};

export default ClientOrderAlerts;
