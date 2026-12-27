import { useSnackbar } from 'notistack';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { CartItem, useCart } from '../contexts/CartContext';
import {
  isCoveredDeliveryWindow,
  resolveDeliveryCoverage,
} from '../utils/checkoutPresentation';
import { getMetaBrowserContext } from '../utils/metaBrowserIds';
import { toOrderItemVariantId } from '../utils/shopperVariantSelection';
import { useApiClient } from './useApiClient';
import {
  metaCheckoutEventId,
  metaPurchaseEventId,
} from '../utils/metaEventIds';
import { useMetaPixel } from './useMetaPixel';

interface CreateOrderRequest {
  items: Array<{
    business_inventory_id: string;
    quantity: number;
    item_variant_id?: string;
  }>;
  delivery_address_id?: string;
  fulfillment_method?: 'delivery' | 'pickup';
  phone_number?: string;
  mobile_payment_phone_id?: string;
  special_instructions?: string;
  /** Required (true) when the order has alcohol; the server rejects it otherwise. */
  alcohol_age_confirmed?: boolean;
  requires_fast_delivery?: boolean;
  discount_code?: string;
  payment_timing?: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';
  payment_method?: 'online' | 'cash_at_pickup';
  eat_in?: boolean;
  delivery_window?: {
    slot_id: string;
    preferred_date: string;
    special_instructions?: string;
  };
  payer_country?: string;
  sending_to_someone_else?: boolean;
  recipient?: {
    name: string;
    phone: string;
    notify_whatsapp: boolean;
  };
}

/** Payer/recipient context for diaspora checkout, sent with preflight and create. */
export interface DiasporaCheckoutOptions {
  payerCountry?: string | null;
  sendingToSomeoneElse?: boolean;
  recipient?: {
    name: string;
    phone: string;
    notify_whatsapp: boolean;
  };
}

interface OrderResult {
  id: string;
  order_number: string;
  total_amount: number;
  service_fee?: number;
  currency: string;
  current_status: string;
  business_id: string;
  payment_rail?: 'stripe' | 'mobile_money';
  checkout_url?: string;
  payment_reference?: string;
  payment_status?: string;
  payment_timing?: string;
  payment_method?: string;
  /** Resolved by the create call (authoritative; the preflight may be stale). */
  pay_after_merchant_confirm?: boolean;
}

function buildMetaPixelPurchaseFromCart(
  cartItems: CartItem[],
  orders: OrderResult[]
) {
  const value = orders.reduce((sum, o) => sum + o.total_amount, 0);
  const categories = cartItems
    .map((c) => c.itemData.contentCategory?.trim())
    .filter((s): s is string => Boolean(s));
  const unique = [...new Set(categories)];
  const content_category =
    unique.length === 0
      ? undefined
      : unique.length === 1
        ? unique[0]
        : unique.join('; ');

  const gCategories = cartItems
    .map((c) => c.itemData.googleProductCategory?.trim())
    .filter((s): s is string => Boolean(s));
  const gUnique = [...new Set(gCategories)];
  const google_product_category =
    gUnique.length === 0
      ? undefined
      : gUnique.length === 1
        ? gUnique[0]
        : gUnique.join('; ');

  return {
    content_type: 'product' as const,
    content_ids: cartItems.map((c) => c.inventoryItemId),
    contents: cartItems.map((c) => ({
      id: c.inventoryItemId,
      quantity: c.quantity,
      item_price: c.itemData.price,
    })),
    value,
    currency: orders[0]?.currency ?? cartItems[0]?.itemData.currency ?? 'USD',
    ...(content_category && { content_category }),
    ...(google_product_category && { google_product_category }),
  };
}

export function parseCheckoutApiError(
  err: any,
  t: (key: string, defaultValue: string) => string
): string {
  const data = err?.response?.data;
  if (data?.error === 'MERCHANT_NOT_ACCEPTING_ORDERS') {
    return (
      data.message ||
      t(
        'checkout.merchantNotAcceptingOrders',
        'This merchant is currently completing account setup and is not yet accepting orders.'
      )
    );
  }
  if (data?.error === 'MERCHANT_PAUSED') {
    return (
      data.message ||
      t(
        'checkout.merchantPaused',
        'This merchant is temporarily not accepting orders. Please try again later.'
      )
    );
  }
  if (data?.error === 'MIXED_COMMISSION_PRICING_MODES') {
    return t(
      'checkout.mixedCommissionPricingModes',
      'Items from store locations with different pricing models cannot be combined in the same order. Please place separate orders for each location.'
    );
  }
  if (data?.error === 'MERCHANT_CLOSED') {
    return (
      data.message ||
      t(
        'checkout.merchantClosed',
        'This merchant is closed right now. Choose a delivery or pickup time when they are open.'
      )
    );
  }
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message;
  }
  if (typeof data?.error === 'string' && data.error.trim()) {
    return data.error;
  }
  return err?.message || 'Failed to create orders';
}

export const useCheckout = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { enqueueSnackbar } = useSnackbar();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const apiClient = useApiClient();
  const { clearCart } = useCart();
  const { trackPurchase, trackInitiateCheckout } = useMetaPixel();

  const groupItemsByBusiness = useCallback((cartItems: CartItem[]) => {
    const itemsByBusiness = new Map<string, CartItem[]>();

    cartItems.forEach((item) => {
      const businessItems = itemsByBusiness.get(item.businessId) || [];
      businessItems.push(item);
      itemsByBusiness.set(item.businessId, businessItems);
    });

    return itemsByBusiness;
  }, []);

  const createOrdersFromCart = useCallback(
    async (
      cartItems: CartItem[],
      deliveryAddressId: string | null,
      phoneNumber?: string,
      specialInstructions?: string,
      discountCode?: string,
      requiresFastDelivery?: boolean,
      fastDeliveryFee?: number,
      paymentTiming: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup' = 'pay_now',
      deliveryWindow?: {
        slot_id: string;
        preferred_date: string;
        special_instructions?: string;
      },
      fulfillmentMethod: 'delivery' | 'pickup' = 'delivery',
      diaspora?: DiasporaCheckoutOptions,
      mobilePaymentPhoneId?: string,
      eatIn?: boolean,
      alcoholAgeConfirmed?: boolean,
      paymentMethod?: 'online' | 'cash_at_pickup'
    ): Promise<OrderResult[]> => {
      if (!apiClient) {
        throw new Error('API client not available');
      }

      if (cartItems.length === 0) {
        throw new Error('No items in cart');
      }

      setLoading(true);
      setError(null);
      let succeeded = false;

      try {
        const preflightItems = cartItems.map((item) => {
          const itemVariantId = toOrderItemVariantId(item.variantId);
          return {
            business_inventory_id: item.inventoryItemId,
            quantity: item.quantity,
            ...(itemVariantId && { item_variant_id: itemVariantId }),
          };
        });
        const checkoutEventId = await metaCheckoutEventId(preflightItems);
        const browser = getMetaBrowserContext();
        const diasporaPayload = {
          ...(diaspora?.payerCountry
            ? { payer_country: diaspora.payerCountry }
            : {}),
          ...(diaspora?.sendingToSomeoneElse
            ? { sending_to_someone_else: true }
            : {}),
          ...(diaspora?.recipient ? { recipient: diaspora.recipient } : {}),
        };

        const preflightResponse = await apiClient.post('/orders/checkout/preflight', {
          items: preflightItems,
          ...(fulfillmentMethod === 'delivery' && deliveryAddressId
            ? { delivery_address_id: deliveryAddressId }
            : {}),
          fulfillment_method: fulfillmentMethod,
          phone_number: phoneNumber,
          ...(mobilePaymentPhoneId
            ? { mobile_payment_phone_id: mobilePaymentPhoneId }
            : {}),
          payment_timing: paymentTiming,
          ...(paymentMethod ? { payment_method: paymentMethod } : {}),
          eventId: checkoutEventId,
          ...diasporaPayload,
          ...browser,
        });

        const preflight = preflightResponse.data;
        const paymentsBlocker = preflight?.blocking_errors?.find(
          (b: { code?: string }) => b.code === 'LOCATION_PAYMENTS_COMING_SOON'
        );
        const merchantBlocker = preflight?.blocking_errors?.find(
          (b: { code?: string }) => b.code === 'MERCHANT_NOT_ACCEPTING_ORDERS'
        );
        const mixedModeBlocker = preflight?.blocking_errors?.find(
          (b: { code?: string }) => b.code === 'MIXED_COMMISSION_PRICING_MODES'
        );
        if (paymentsBlocker || merchantBlocker || mixedModeBlocker || preflight?.can_proceed === false) {
          const message = mixedModeBlocker
            ? t(
                'checkout.mixedCommissionPricingModes',
                'Items from store locations with different pricing models cannot be combined in the same order. Please place separate orders for each location.'
              )
            : paymentsBlocker?.message ||
              merchantBlocker?.message ||
              preflight?.blocking_errors?.[0]?.message ||
              t('checkout.error', 'Checkout could not proceed');
          throw Object.assign(new Error(message), {
            response: {
              data: {
                error:
                  mixedModeBlocker?.code ||
                  paymentsBlocker?.code ||
                  merchantBlocker?.code ||
                  'CHECKOUT_BLOCKED',
                message,
              },
            },
          });
        }

        // Match CAPI: fire Pixel when preflight can_proceed (same gate as
        // scheduleInitiateCheckout). Use preflight group totals for value.
        const groups = preflight?.groups ?? [];
        const checkoutValue =
          groups.reduce(
            (sum: number, g: { total?: number }) => sum + (g.total || 0),
            0
          ) ||
          cartItems.reduce(
            (sum, item) => sum + item.itemData.price * item.quantity,
            0
          );
        trackInitiateCheckout(
          {
            content_type: 'product',
            content_ids: cartItems.map((c) => c.inventoryItemId),
            contents: cartItems.map((c) => ({
              id: c.inventoryItemId,
              quantity: c.quantity,
              item_price: c.itemData.price,
            })),
            value: checkoutValue,
            currency:
              groups[0]?.currency ?? cartItems[0]?.itemData.currency ?? 'USD',
          },
          { eventID: checkoutEventId }
        );

        // #594: with ASAP out but dedicated-covered slots, delivery is still
        // allowed for one of those slots only (the server re-checks at create).
        const coverage = resolveDeliveryCoverage(preflight?.delivery_availability);
        if (
          fulfillmentMethod === 'delivery' &&
          preflight?.delivery_availability?.available === false &&
          !(
            coverage.scheduledOnly &&
            isCoveredDeliveryWindow(deliveryWindow, coverage.coveredSlots)
          )
        ) {
          const message = t(
            'orders.deliveryAvailability.unavailable',
            'Delivery is currently unavailable.'
          );
          throw Object.assign(new Error(message), {
            response: {
              data: { error: 'DELIVERY_UNAVAILABLE', message },
            },
          });
        }

        // Group items by business
        const itemsByBusiness = groupItemsByBusiness(cartItems);

        // Sequential creation so only the first order receives the first-delivery promo
        const orders: OrderResult[] = [];
        const businessGroups = [...itemsByBusiness.entries()];
        for (const [, items] of businessGroups) {
          const orderData: CreateOrderRequest = {
            items: items.map((item) => {
              const itemVariantId = toOrderItemVariantId(item.variantId);
              return {
                business_inventory_id: item.inventoryItemId,
                quantity: item.quantity,
                ...(itemVariantId && { item_variant_id: itemVariantId }),
              };
            }),
            ...(fulfillmentMethod === 'delivery' && deliveryAddressId
              ? { delivery_address_id: deliveryAddressId }
              : {}),
            fulfillment_method: fulfillmentMethod,
            ...(eatIn && fulfillmentMethod === 'pickup' ? { eat_in: true } : {}),
            phone_number: phoneNumber,
            ...(mobilePaymentPhoneId
              ? { mobile_payment_phone_id: mobilePaymentPhoneId }
              : {}),
            special_instructions: specialInstructions,
            ...(alcoholAgeConfirmed ? { alcohol_age_confirmed: true } : {}),
            discount_code: discountCode,
            requires_fast_delivery:
              fulfillmentMethod === 'pickup' ? false : requiresFastDelivery,
            payment_timing: paymentTiming,
            ...(paymentMethod ? { payment_method: paymentMethod } : {}),
            ...(deliveryWindow ? { delivery_window: deliveryWindow } : {}),
          ...diasporaPayload,
          ...browser,
        };

        const response = await apiClient.post('/orders', orderData);

          if (!response.data.success) {
            throw new Error(
              response.data.message || 'Failed to create order'
            );
          }

          orders.push(response.data.order);
        }

        // Pixel Purchase only when already paid (wallet / immediate pay_now).
        // Deferred and Stripe unpaid flows rely on CAPI order.paid alone.
        businessGroups.forEach(([, items], index) => {
          const order = orders[index];
          if (!order?.id || order.checkout_url) return;
          if (order.payment_status !== 'paid') return;
          trackPurchase(buildMetaPixelPurchaseFromCart(items, [order]), {
            eventID: metaPurchaseEventId(order.id),
          });
        });

        // Clear cart after successful order creation
        clearCart();

        enqueueSnackbar(t('checkout.success', 'Orders created successfully!'), {
          variant: 'success',
        });

        succeeded = true;
        return orders;
      } catch (err: any) {
        const errorMessage = parseCheckoutApiError(err, t);
        setError(errorMessage);

        enqueueSnackbar(
          t('checkout.error', 'Failed to create orders: {{error}}', {
            error: errorMessage,
          }),
          { variant: 'error' }
        );

        throw err;
      } finally {
        if (!succeeded) {
          setLoading(false);
        }
      }
    },
    [
      apiClient,
      groupItemsByBusiness,
      clearCart,
      enqueueSnackbar,
      t,
      trackPurchase,
      trackInitiateCheckout,
    ]
  );

  const createSingleOrder = useCallback(
    async (
      inventoryItemId: string,
      quantity: number,
      businessId: string,
      deliveryAddressId: string,
      phoneNumber?: string,
      specialInstructions?: string,
      requiresFastDelivery?: boolean,
      fastDeliveryFee?: number,
      deliveryWindow?: {
        slot_id: string;
        preferred_date: string;
        special_instructions?: string;
      },
      itemVariantId?: string
    ): Promise<OrderResult> => {
      if (!apiClient) {
        throw new Error('API client not available');
      }

      setLoading(true);
      setError(null);
      let succeeded = false;

      try {
        const resolvedVariantId = toOrderItemVariantId(itemVariantId);
        const orderData: CreateOrderRequest = {
          items: [
            {
              business_inventory_id: inventoryItemId,
              quantity: quantity,
              ...(resolvedVariantId && {
                item_variant_id: resolvedVariantId,
              }),
            },
          ],
          delivery_address_id: deliveryAddressId,
          phone_number: phoneNumber,
          special_instructions: specialInstructions,
          requires_fast_delivery: requiresFastDelivery,
          delivery_window: deliveryWindow,
          ...getMetaBrowserContext(),
        };

        const response = await apiClient.post('/orders', orderData);

        if (!response.data.success) {
          throw new Error(response.data.message || 'Failed to create order');
        }

        enqueueSnackbar(t('checkout.success', 'Order created successfully!'), {
          variant: 'success',
        });

        succeeded = true;
        return response.data.order;
      } catch (err: any) {
        const errorMessage = parseCheckoutApiError(err, t);
        setError(errorMessage);

        enqueueSnackbar(
          t('checkout.error', 'Failed to create order: {{error}}', {
            error: errorMessage,
          }),
          { variant: 'error' }
        );

        throw err;
      } finally {
        if (!succeeded) {
          setLoading(false);
        }
      }
    },
    [apiClient, enqueueSnackbar, t]
  );

  const proceedToOrderConfirmation = useCallback(
    (orders: OrderResult[]) => {
      // Navigate to order confirmation with multiple orders
      navigate('/orders/confirmation', {
        state: {
          orders: orders,
          multipleOrders: orders.length > 1,
        },
      });
    },
    [navigate]
  );

  return {
    createOrdersFromCart,
    createSingleOrder,
    proceedToOrderConfirmation,
    loading,
    error,
  };
};
