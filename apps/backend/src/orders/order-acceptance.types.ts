export type OrderAcceptanceState =
  | 'scheduled'
  | 'awaiting_acceptance'
  | 'no_response'
  | 'grace'
  | 'accepted';

export const CONFIRMABLE_ACCEPTANCE_STATES: OrderAcceptanceState[] = [
  'scheduled',
  'awaiting_acceptance',
  'no_response',
  'grace',
];

export const ACTIVATION_LEAD_MINUTES_ALLOWED = [30, 60, 120] as const;

export const MERCHANT_NO_RESPONSE_REASON_ID = 19;

export type ReliabilityTier = 'ok' | 'warn' | 'demote' | 'restrict' | 'suspend';

export interface PendingAcceptanceOrder {
  id: string;
  order_number: string;
  current_status: string;
  acceptance_state: OrderAcceptanceState | null;
  acceptance_deadline_at: string | null;
  grace_deadline_at: string | null;
  busy_extra_prep_minutes: number;
  estimated_prep_minutes: number | null;
  created_at: string;
  updated_at?: string | null;
  total_amount: number;
  /** Business-visible amounts: the incoming-order alert shows item amounts, never the client service fee. */
  subtotal?: number | null;
  pricing_version?: number | null;
  merchant_items_subtotal?: number | null;
  currency: string;
  fulfillment_method?: string | null;
  fulfillment_timing?: 'asap' | 'scheduled' | null;
  /** Cooked-food MoMo: client pays after merchant confirm. */
  pay_after_merchant_confirm?: boolean | null;
  is_cooked_food_pickup?: boolean | null;
  business_id: string;
  client?: {
    user?: {
      first_name?: string | null;
      last_name?: string | null;
    } | null;
  } | null;
  order_items?: Array<{
    item_name?: string | null;
    quantity?: number | null;
    item?: {
      is_cooked_food?: boolean | null;
      item_sub_category?: {
        name?: string | null;
        item_category?: { name?: string | null } | null;
      } | null;
    } | null;
  }>;
}
