/** POST /orders body (aligned with `CreateOrderRequest` in Nest `hasura-user.service`). */

export interface CreateOrderLineItem {
  business_inventory_id: string;
  quantity: number;
  item_variant_id?: string;
}

/**
 * Recipient contact details for diaspora orders (when someone else is receiving).
 */
export interface RecipientContact {
  /** Full name of the recipient. */
  name: string;
  /** E.164 phone number of the recipient. */
  phone: string;
  /** True to send WhatsApp updates to the recipient. */
  notify_whatsapp?: boolean;
}

export interface CreateOrderPayload {
  items: CreateOrderLineItem[];
  special_instructions?: string;
  /** Required (true) when the order has alcohol; the server rejects it otherwise. */
  alcohol_age_confirmed?: boolean;
  fulfillment_method?: 'delivery' | 'pickup' | 'shipping';
  /** Cooked-food pickup only. Asks for a table. */
  eat_in?: boolean;
  delivery_address_id?: string;
  /** Linked `user_mobile_payment_phones` row for MoMo checkout. */
  mobile_payment_phone_id?: string;
  /** @deprecated Prefer mobile_payment_phone_id */
  phone_number?: string;
  requires_fast_delivery?: boolean;
  payment_timing?: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';
  payment_method?: 'online' | 'cash_at_pickup';
  discount_code?: string;
  /** Request a PaymentIntent client secret for the native PaymentSheet. */
  stripe_payment_method?: 'payment_sheet';
  delivery_window?: {
    slot_id: string;
    preferred_date: string;
    special_instructions?: string;
  };
  /** Recipient contact details for diaspora orders (when someone else is receiving). */
  recipient?: RecipientContact;
}

export interface CreatedOrder {
  id: string;
  order_number?: string;
  payment_rail?: 'stripe' | 'mobile_money' | null;
  payment_method?: string | null;
  /** Present on Stripe-rail orders created with `stripe_payment_method: 'payment_sheet'`. */
  payment_intent_client_secret?: string | null;
  payment_reference?: string;
  payment_transaction?: {
    success?: boolean;
    transaction_id?: string | null;
    message?: string;
    mode?: string;
  };
  /** Database transaction ID (for MoMo deposit collect). */
  database_transaction?: {
    id?: string;
  };
  payment_status?: string;
  current_status?: string;
  /** Deposit amount charged (XAF). Present on MoMo deposit orders. #275 merged @ 3ed60fab. */
  deposit_amount?: number | null;
  /** Remaining amount due after deposit (= total − deposit). #275 merged @ 3ed60fab. */
  amount_due?: number | null;
  /** Deposit payment status (backend enum: none|pending|paid|failed|forfeited|refunded; pending_payment is current_status). #275 merged @ 3ed60fab. */
  deposit_status?: 'none' | 'pending' | 'paid' | 'failed' | 'forfeited' | 'refunded' | null;
  /** Database transaction ID for MoMo deposit collect (FK to mobile_payment_transactions). #275 merged @ 3ed60fab. */
  deposit_mobile_payment_transaction_id?: string | null;
  /** Resolved by the create call (authoritative; the preflight may be stale). */
  pay_after_merchant_confirm?: boolean | null;
  pay_after_agent_assigned?: boolean | null;
  payment_requested_at?: string | null;
}

export interface CreateOrderResponse {
  success: boolean;
  order?: CreatedOrder;
  message?: string;
  error?: string;
  data?: {
    orderNumber?: string;
    error?: string;
    message?: string;
    errorCode?: string;
  };
}
