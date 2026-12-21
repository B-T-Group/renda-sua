import { Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';

export type StripePaymentEntity =
  | 'order'
  | 'account'
  | 'claim_order'
  | 'rental_booking'
  | 'order_cash_reconciliation'
  | 'token'
  | 'reel_ai_token'
  | 'business_boost';

export type StripeTransactionStatus =
  | 'pending'
  | 'authorized'
  | 'capture_pending'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'expired'
  | 'refunded'
  | 'disputed';

export type StripeCaptureMethod = 'automatic' | 'manual';

export interface StripePaymentTransaction {
  id: string;
  reference: string;
  amount: number;
  currency: string;
  description?: string;
  status: StripeTransactionStatus;
  transaction_type: 'PAYMENT' | 'GIVE_CHANGE';
  capture_method?: StripeCaptureMethod;
  stripe_session_id?: string;
  stripe_payment_intent_id?: string;
  payment_url?: string;
  account_id?: string;
  payment_entity?: StripePaymentEntity;
  entity_id?: string;
  customer_email?: string;
  error_message?: string;
  error_code?: string;
  authorized_at?: string;
  captured_at?: string;
  authorization_expires_at?: string;
  created_at: string;
  updated_at: string;
}

/** Statuses that represent a real payment we must capture, refund, or cancel. */
const LIVE_STRIPE_TX_STATUSES: ReadonlySet<StripeTransactionStatus> = new Set([
  'capture_pending',
  'authorized',
  'success',
  'refunded',
  'disputed',
]);

/**
 * Prefer a live payment over a newer abandoned checkout retry.
 * `rows` must be ordered by created_at descending.
 */
export function preferLiveStripeTransaction(
  rows: StripePaymentTransaction[]
): StripePaymentTransaction | null {
  const live = rows.find((row) => LIVE_STRIPE_TX_STATUSES.has(row.status));
  if (live) return live;
  const pending = rows.find((row) => row.status === 'pending');
  return pending ?? rows[0] ?? null;
}

export interface CreateStripeTransactionData {
  reference: string;
  amount: number;
  currency: string;
  description?: string;
  account_id?: string;
  transaction_type?: 'PAYMENT' | 'GIVE_CHANGE';
  payment_entity?: StripePaymentEntity;
  entity_id?: string;
  customer_email?: string;
  success_url?: string;
  cancel_url?: string;
  capture_method?: StripeCaptureMethod;
}

export interface UpdateStripeTransactionData {
  status?: StripeTransactionStatus;
  stripe_session_id?: string;
  stripe_payment_intent_id?: string;
  payment_url?: string;
  error_message?: string;
  error_code?: string;
  authorized_at?: string;
  captured_at?: string;
  authorization_expires_at?: string;
  amount?: number;
  amount_subtotal?: number;
  amount_tax?: number;
  stripe_tax_calculation_id?: string;
}

const TRANSACTION_FIELDS = `
  id
  reference
  amount
  currency
  description
  status
  transaction_type
  capture_method
  stripe_session_id
  stripe_payment_intent_id
  payment_url
  account_id
  payment_entity
  entity_id
  customer_email
  error_message
  error_code
  authorized_at
  captured_at
  authorization_expires_at
  created_at
  updated_at
`;

@Injectable()
export class StripePaymentsDatabaseService {
  constructor(private readonly hasuraService: HasuraSystemService) {}

  async createTransaction(
    data: CreateStripeTransactionData
  ): Promise<StripePaymentTransaction> {
    const mutation = `
      mutation CreateStripePaymentTransaction($data: stripe_payment_transactions_insert_input!) {
        insert_stripe_payment_transactions_one(object: $data) {
          ${TRANSACTION_FIELDS}
        }
      }
    `;
    const response = await this.hasuraService.executeMutation(mutation, {
      data: { ...data, status: 'pending' },
    });
    return response.insert_stripe_payment_transactions_one;
  }

  async updateTransaction(
    id: string,
    data: UpdateStripeTransactionData
  ): Promise<StripePaymentTransaction> {
    const mutation = `
      mutation UpdateStripePaymentTransaction(
        $id: uuid!
        $data: stripe_payment_transactions_set_input!
      ) {
        update_stripe_payment_transactions_by_pk(pk_columns: { id: $id }, _set: $data) {
          ${TRANSACTION_FIELDS}
        }
      }
    `;
    const response = await this.hasuraService.executeMutation(mutation, {
      id,
      data,
    });
    return response.update_stripe_payment_transactions_by_pk;
  }

  async getTransactionById(
    id: string
  ): Promise<StripePaymentTransaction | null> {
    const query = `
      query GetStripeTransactionById($id: uuid!) {
        stripe_payment_transactions_by_pk(id: $id) { ${TRANSACTION_FIELDS} }
      }
    `;
    const response = await this.hasuraService.executeQuery(query, { id });
    return response.stripe_payment_transactions_by_pk || null;
  }

  async getTransactionByReference(
    reference: string
  ): Promise<StripePaymentTransaction | null> {
    return this.getTransactionByField('reference', reference);
  }

  async getTransactionBySessionId(
    sessionId: string
  ): Promise<StripePaymentTransaction | null> {
    return this.getTransactionByField('stripe_session_id', sessionId);
  }

  async getTransactionByPaymentIntentId(
    paymentIntentId: string
  ): Promise<StripePaymentTransaction | null> {
    return this.getTransactionByField(
      'stripe_payment_intent_id',
      paymentIntentId
    );
  }

  private async getTransactionByField(
    field: string,
    value: string
  ): Promise<StripePaymentTransaction | null> {
    const query = `
      query GetStripeTransactionByField($value: String!) {
        stripe_payment_transactions(
          where: { ${field}: { _eq: $value } }
          limit: 1
        ) { ${TRANSACTION_FIELDS} }
      }
    `;
    const response = await this.hasuraService.executeQuery(query, { value });
    return (response.stripe_payment_transactions || [])[0] || null;
  }

  /**
   * Best non-failed transaction for an entity (order/booking number).
   * Failed and later pending retries share entity_id; prefer a live payment
   * over a newer abandoned checkout row so capture/refund hit the paid PI.
   */
  async getTransactionByEntityId(
    entityId: string
  ): Promise<StripePaymentTransaction | null> {
    const query = `
      query GetStripeTransactionByEntityId($entityId: String!) {
        stripe_payment_transactions(
          where: {
            entity_id: { _eq: $entityId }
            status: { _neq: "failed" }
          }
          order_by: { created_at: desc }
          limit: 20
        ) { ${TRANSACTION_FIELDS} }
      }
    `;
    const response = await this.hasuraService.executeQuery(query, { entityId });
    return preferLiveStripeTransaction(
      response.stripe_payment_transactions || []
    );
  }

  /**
   * True when a pending (or authorized) Stripe rental_booking payment already
   * exists for this booking number — used to avoid duplicate Checkout sessions.
   */
  async hasPendingRentalBookingPayment(
    bookingNumber: string
  ): Promise<boolean> {
    const query = `
      query HasPendingStripeRentalBookingPayment($bookingNumber: String!) {
        stripe_payment_transactions(
          where: {
            payment_entity: { _eq: "rental_booking" }
            entity_id: { _eq: $bookingNumber }
            status: { _in: ["pending", "authorized", "capture_pending"] }
          }
          limit: 1
        ) {
          id
          status
          stripe_session_id
        }
      }
    `;
    const response = await this.hasuraService.executeQuery<{
      stripe_payment_transactions: Array<{
        id: string;
        status: string;
        stripe_session_id?: string | null;
      }>;
    }>(query, { bookingNumber });
    return (response.stripe_payment_transactions ?? []).length > 0;
  }

  async getPendingRentalBookingPayment(
    bookingNumber: string
  ): Promise<StripePaymentTransaction | null> {
    const entityIds = [bookingNumber, `fee:${bookingNumber}`];
    const query = `
      query GetPendingStripeRentalBookingPayment($entityIds: [String!]!) {
        stripe_payment_transactions(
          where: {
            payment_entity: { _eq: "rental_booking" }
            entity_id: { _in: $entityIds }
            status: { _in: ["pending", "authorized", "capture_pending"] }
          }
          order_by: { created_at: desc }
          limit: 1
        ) { ${TRANSACTION_FIELDS} }
      }
    `;
    const response = await this.hasuraService.executeQuery(query, {
      entityIds,
    });
    return (response.stripe_payment_transactions || [])[0] || null;
  }

  async listTransactions(filters: {
    accountId?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<StripePaymentTransaction[]> {
    const where: Record<string, unknown> = {};
    if (filters.accountId) where.account_id = { _eq: filters.accountId };
    if (filters.status) where.status = { _eq: filters.status };
    const query = `
      query ListStripeTransactions(
        $where: stripe_payment_transactions_bool_exp
        $limit: Int!
        $offset: Int!
      ) {
        stripe_payment_transactions(
          where: $where
          order_by: { created_at: desc }
          limit: $limit
          offset: $offset
        ) { ${TRANSACTION_FIELDS} }
      }
    `;
    const response = await this.hasuraService.executeQuery(query, {
      where,
      limit: filters.limit ?? 20,
      offset: filters.offset ?? 0,
    });
    return response.stripe_payment_transactions || [];
  }

  /**
   * Insert an event row, returning true only when this event is new. Relies on
   * the unique constraint on event_id for idempotent webhook processing.
   */
  async recordEvent(
    eventId: string,
    eventType: string,
    source: 'payments' | 'connect',
    payload: unknown
  ): Promise<boolean> {
    const mutation = `
      mutation RecordStripeEvent($data: stripe_events_insert_input!) {
        insert_stripe_events_one(
          object: $data
          on_conflict: {
            constraint: stripe_events_event_id_key
            update_columns: []
          }
        ) {
          id
        }
      }
    `;
    const response = await this.hasuraService.executeMutation(mutation, {
      data: {
        event_id: eventId,
        event_type: eventType,
        source,
        payload,
      },
    });
    // Hasura returns null on ON CONFLICT DO NOTHING, so a non-null row means
    // this event was newly inserted (i.e. not previously seen).
    return !!response.insert_stripe_events_one?.id;
  }

  async markEventProcessed(eventId: string): Promise<void> {
    const mutation = `
      mutation MarkStripeEventProcessed($eventId: String!) {
        update_stripe_events(
          where: { event_id: { _eq: $eventId } }
          _set: { processed_at: "now()" }
        ) {
          affected_rows
        }
      }
    `;
    await this.hasuraService.executeMutation(mutation, { eventId });
  }

  async createRefundRecord(data: {
    stripe_refund_id?: string;
    stripe_payment_intent_id: string;
    stripe_payment_transaction_id?: string;
    order_id: string;
    amount: number;
    currency: string;
    reason?: string;
    cancellation_fee?: number | null;
    cancelled_by?: string | null;
    refund_type?: string | null;
    refund_request_id?: string | null;
    refund_payment_id?: string | null;
    /** Tax returned to the card on top of `amount` (tax-inclusive refunds). Default 0. */
    tax_refund_amount?: number;
    metadata?: Record<string, unknown>;
  }): Promise<{ id: string }> {
    const mutation = `
      mutation CreateStripeRefund($data: stripe_refunds_insert_input!) {
        insert_stripe_refunds_one(object: $data) {
          id
        }
      }
    `;
    const response = await this.hasuraService.executeMutation(mutation, {
      data: {
        ...data,
        cancellation_fee: data.cancellation_fee ?? 0,
        status: 'pending',
      },
    });
    return response.insert_stripe_refunds_one;
  }

  async linkStripeRefundRecord(
    refundDbId: string,
    stripeRefundId: string,
    status: string
  ): Promise<void> {
    const mutation = `
      mutation LinkStripeRefund($id: uuid!, $data: stripe_refunds_set_input!) {
        update_stripe_refunds_by_pk(pk_columns: { id: $id }, _set: $data) {
          id
        }
      }
    `;
    await this.hasuraService.executeMutation(mutation, {
      id: refundDbId,
      data: {
        stripe_refund_id: stripeRefundId,
        status,
        updated_at: new Date().toISOString(),
      },
    });
  }

  async sumSucceededRefundsForOrder(orderId: string): Promise<number> {
    const query = `
      query SumRefunds($orderId: uuid!) {
        stripe_refunds_aggregate(
          where: { order_id: { _eq: $orderId }, status: { _eq: succeeded } }
        ) {
          aggregate { sum { amount } }
        }
      }
    `;
    const response = await this.hasuraService.executeQuery(query, { orderId });
    const sum = response.stripe_refunds_aggregate?.aggregate?.sum?.amount;
    return Number(sum ?? 0);
  }

  /**
   * Succeeded refunds of an order, split into the ledger part (`amount`) and the tax part
   * returned on top of it (`tax_refund_amount`, 0 for refunds that were pre-tax only).
   */
  async sumSucceededRefundPartsForOrder(
    orderId: string
  ): Promise<{ amount: number; taxAmount: number }> {
    const query = `
      query SumRefundParts($orderId: uuid!) {
        stripe_refunds_aggregate(
          where: { order_id: { _eq: $orderId }, status: { _eq: succeeded } }
        ) {
          aggregate { sum { amount tax_refund_amount } }
        }
      }
    `;
    const response = await this.hasuraService.executeQuery(query, { orderId });
    const sum = response.stripe_refunds_aggregate?.aggregate?.sum;
    return {
      amount: Number(sum?.amount ?? 0),
      taxAmount: Number(sum?.tax_refund_amount ?? 0),
    };
  }

  async getRefundFullByStripeId(stripeRefundId: string): Promise<{
    id: string;
    status: string;
    amount: number;
    refund_type: string | null;
    refund_payment_id: string | null;
  } | null> {
    const query = `
      query GetStripeRefundFull($stripeRefundId: String!) {
        stripe_refunds(where: { stripe_refund_id: { _eq: $stripeRefundId } }, limit: 1) {
          id
          status
          amount
          refund_type
          refund_payment_id
        }
      }
    `;
    const response = await this.hasuraService.executeQuery(query, { stripeRefundId });
    return (response.stripe_refunds || [])[0] || null;
  }

  async getRefundByRefundPaymentId(refundPaymentId: string): Promise<{
    id: string;
    status: string;
    amount: number;
    refund_type: string | null;
    refund_payment_id: string | null;
  } | null> {
    const query = `
      query GetRefundByPayment($paymentId: uuid!) {
        stripe_refunds(where: { refund_payment_id: { _eq: $paymentId } }, limit: 1) {
          id
          status
          amount
          refund_type
          refund_payment_id
        }
      }
    `;
    const response = await this.hasuraService.executeQuery(query, {
      paymentId: refundPaymentId,
    });
    return (response.stripe_refunds || [])[0] || null;
  }

  async updateRefundByStripeId(
    stripeRefundId: string,
    data: {
      status?: string;
      failure_reason?: string;
    }
  ): Promise<{ id: string } | null> {
    const mutation = `
      mutation UpdateStripeRefund($stripeRefundId: String!, $data: stripe_refunds_set_input!) {
        update_stripe_refunds(
          where: { stripe_refund_id: { _eq: $stripeRefundId } }
          _set: $data
        ) {
          returning {
            id
          }
        }
      }
    `;
    const response = await this.hasuraService.executeMutation(mutation, {
      stripeRefundId,
      data,
    });
    return (response.update_stripe_refunds?.returning || [])[0] || null;
  }

  async getRefundByStripeId(stripeRefundId: string): Promise<{
    id: string;
    status: string;
    amount: number;
  } | null> {
    const query = `
      query GetStripeRefund($stripeRefundId: String!) {
        stripe_refunds(where: { stripe_refund_id: { _eq: $stripeRefundId } }, limit: 1) {
          id
          status
          amount
        }
      }
    `;
    const response = await this.hasuraService.executeQuery(query, { stripeRefundId });
    return (response.stripe_refunds || [])[0] || null;
  }

  async listRefundsForOrder(orderId: string): Promise<Array<{
    id: string;
    stripe_refund_id: string;
    amount: number;
    tax_refund_amount: number;
    currency: string;
    status: string;
    cancellation_fee: number;
    cancelled_by: string;
    created_at: string;
  }>> {
    const query = `
      query ListRefundsForOrder($orderId: uuid!) {
        stripe_refunds(
          where: { order_id: { _eq: $orderId } }
          order_by: { created_at: desc }
        ) {
          id
          stripe_refund_id
          amount
          tax_refund_amount
          currency
          status
          cancellation_fee
          cancelled_by
          created_at
        }
      }
    `;
    const response = await this.hasuraService.executeQuery(query, { orderId });
    return response.stripe_refunds || [];
  }
}
