export interface NotificationData {
  orderId: string;
  /** Client profile id (orders.client_id) for SMS dedupe / lookups */
  clientId?: string;
  /** users.id for the order's client (exclude actor from notifications) */
  clientUserId?: string;
  /** users.id for the order's business owner */
  businessUserId?: string;
  /** users.id for the assigned delivery agent */
  assignedAgentUserId?: string;
  orderNumber: string;
  clientName: string;
  /** Omit or null when the user has no email — email notifications are skipped for that recipient */
  clientEmail?: string | null;
  /** Client phone for SMS fallback when email is absent */
  clientPhone?: string | null;
  businessName: string;
  /** Store or location name (e.g. Downtown Store), when available */
  businessLocationName?: string;
  /** Order business_location_id for location-delegate fan-out */
  businessLocationId?: string;
  businessEmail?: string | null;
  businessVerified?: boolean;
  agentName?: string;
  agentEmail?: string;
  orderStatus: string;
  orderItems: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    /** Net pricing: the business's own unit price (order_items.merchant_unit_price). */
    merchantUnitPrice?: number | null;
  }>;
  subtotal: number;
  /** Net pricing columns, used only to compute what the business sees. */
  pricingVersion?: number | null;
  merchantItemsSubtotal?: number | null;
  itemTaxAmount?: number | null;
  deliveryFee: number;
  fastDeliveryFee?: number;
  taxAmount: number;
  /** Flat Rendasua service fee included in totalAmount. Omitted or 0 hides the email row. */
  serviceFee?: number;
  totalAmount: number;
  currency: string;
  /** What the client paid (combined tax, total incl. tax), as on the client receipt. Client order-created email only. */
  clientTotals?: { taxTotal: number; totalPaid: number };
  deliveryAddress: string;
  estimatedDeliveryTime?: string;
  specialInstructions?: string;
  notes?: string;
  clientPreferredLanguage?: string;
  businessPreferredLanguage?: string;
  agentPreferredLanguage?: string;
  /** delivery | pickup — drives ready-for-pickup copy */
  fulfillmentMethod?: 'delivery' | 'pickup' | string | null;
  fulfillmentTiming?: 'asap' | 'scheduled' | string | null;
  /** pay_now | pay_at_delivery | pay_at_pickup */
  paymentTiming?: string | null;
  /** pending | paid | authorized | … */
  paymentStatus?: string | null;
  /** Seconds the merchant has to confirm before acceptance escalate/grace */
  acceptanceTimeoutSeconds?: number;
  /** asap = interrupt push; scheduled = soft notify (no SLA yet) */
  acceptanceMode?: 'asap' | 'scheduled';
  acceptanceActivatesAt?: string;
  /** Cooked-food ASAP pickup: merchant ready-in minutes after confirm */
  readyInMinutes?: number | null;
  isCookedFoodPickup?: boolean | null;
  /** MoMo cooked-food: client pays after merchant confirm */
  payAfterMerchantConfirm?: boolean | null;
  /** Shown on the unpaid pay-after confirm push: percent of items kept if they cancel after paying. */
  cancellationFeePercent?: number | null;
  /** Eat-in cooked food: table the kitchen gave at confirm (client push only). */
  tableLabel?: string | null;
  /** orders.eat_in: cooked-food pickup the client eats at the restaurant. */
  eatIn?: boolean | null;
}

export interface RentalPeriodEndedEmailPayload {
  bookingId: string;
  rentalItemName: string;
  endAt: string;
  clientUserId: string;
  businessUserId: string;
  /** End of the penalty-free return grace (listing wall clock), when the booking has one. */
  graceEndsAt?: string | null;
  /** The listing has an hourly rate, so late fees follow the grace. */
  lateFees?: boolean;
  timeZone?: string | null;
}

export interface RentalListingModerationEmailPayload {
  listingId: string;
  rentalItemName: string;
  businessUserId: string;
}

export interface RentalListingRejectedEmailPayload
  extends RentalListingModerationEmailPayload {
  rejectionReason: string;
}

export interface RentalListingAiProposalEmailPayload
  extends RentalListingModerationEmailPayload {
  proposalSummary: string;
}

export interface SaleItemModerationEmailPayload {
  itemId: string;
  itemName: string;
  businessUserId: string;
}

export interface SaleItemRejectedEmailPayload
  extends SaleItemModerationEmailPayload {
  rejectionReason: string;
}

export interface SaleItemAiProposalEmailPayload
  extends SaleItemModerationEmailPayload {
  proposalSummary: string;
}

export interface BusinessRentalBookingRequestEmailPayload {
  businessUserId: string;
  requestId: string;
  listingId: string;
  rentalItemName: string;
  locationName: string;
  requestedStartAt: string;
  requestedEndAt: string;
  clientName: string;
}

export interface BusinessProductInterestNotificationPayload {
  businessUserId: string;
  requestId: string;
  itemName: string;
  locationName: string;
  clientName: string;
  clientEmail?: string | null;
  clientPhone?: string | null;
  clientNote?: string | null;
  inventoryId: string;
  /** 'public_export_catalog' marks a partner inquiry from the public /exports/{cc} page. */
  source?: 'in_app' | 'public_export_catalog';
  /** Browsing market of the sender (ISO-2). */
  viewerCountryCode?: string | null;
}

export interface ClientRentalRequestAcceptedEmailPayload {
  clientUserId: string;
  requestId: string;
  rentalItemName: string;
  businessName: string;
  bookingNumber: string;
  contractExpiresAt: string;
  requestedStartAt: string;
  requestedEndAt: string;
}

export interface ClientRentalRequestRejectedEmailPayload {
  clientUserId: string;
  requestId: string;
  rentalItemName: string;
  businessName: string;
  unavailableReasonCode: string;
  businessResponseNote?: string | null;
}

export interface FirstOrderCompletedEmailPayload {
  to: string;
  preferredLanguage?: string | null;
  clientName: string;
  discountCode: string;
  orderUrl: string;
}

export interface ReferralRewardEmailPayload {
  to: string;
  preferredLanguage?: string | null;
  clientName: string;
  discountCode: string;
}

export interface ClientOrderPaymentFailedEmailPayload {
  to: string;
  preferredLanguage?: string | null;
  clientName: string;
  orderNumber: string;
  orderUrl: string;
  failureMessage: string;
}

export interface AgentOrderPaymentFailedEmailPayload {
  to: string;
  preferredLanguage?: string | null;
  agentName: string;
  orderNumber: string;
  orderUrl: string;
  failureMessage: string;
}

export interface AgentBusinessReferredEmailPayload {
  to: string;
  preferredLanguage?: string | null;
  recipientName: string;
  businessName: string;
  businessOwnerName: string;
  paymentRail: 'stripe' | 'mobile_money';
  dashboardUrl: string;
}
