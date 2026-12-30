export interface TopViewedProduct {
  inventoryItemId: string;
  itemId: string;
  itemName: string;
  imageUrl: string | null;
  viewsCount: number;
}

export interface DashboardAggregates {
  ordersTotal: number;
  ordersByStatus: Record<string, number>;
  pendingCashReconciliationCount: number;
  itemCount: number;
  rentalItemCount: number;
  locationCount: number;
  inventoryCount: number;
  pendingFailedDeliveriesCount: number;
  /** Distinct clients who ordered or rented from this business. */
  uniqueClientCount: number;
  conditionDeclines90d?: number | null;
  pickupsReached90d?: number | null;
  totalProductViews: number;
  productViewsLast7d: number;
  /** All-time shopper likes on the business's active sale items. */
  totalItemLikes?: number;
  topViewedProducts: TopViewedProduct[];
  approvedItemCount?: number;
  approvedRentalCount?: number;
  hasLogo?: boolean;
  hasOperatingHours?: boolean;
  lastCatalogItemAt?: string | null;
  itemsNeedingAiCleanupCount?: number;
  pendingItemCount?: number;
  rejectedItemCount?: number;
  topViewedOutOfStockCount?: number;
  tipsRemindersEnabled?: boolean;
  boostEligibility?: import('../../utils/boostEligibility').BoostEligibility | null;
  approvedReelCount?: number;
  /** Non-deleted reels (any status). */
  reelCount?: number;
  /** Sum of views on approved/ready reels. */
  reelViewCount?: number;
  /** Sum of likes on approved/ready reels. */
  reelLikeCount?: number;
  /** Rental listings awaiting moderation (included in pendingItemCount). */
  pendingRentalCount?: number;
  /** Rental listings declined (included in rejectedItemCount). */
  rejectedRentalCount?: number;
  /** The declined sale item, set only when exactly one sale item is declined. */
  rejectedItemId?: string | null;
  /** Order subtotals created today in the owner's zone; rentals excluded. */
  salesToday?: number;
  ordersToday?: number;
  /** Last 7 calendar days including today, owner's zone; same rules as salesToday. */
  salesLast7d?: number;
  ordersLast7d?: number;
  /** Views (item x viewer rows) whose last view is today / in the last 7 calendar days. */
  productViewsToday?: number;
  productViews7d?: number;
  /** Shopper likes created today / in the last 7 calendar days. */
  itemLikesToday?: number;
  itemLikesLast7d?: number;
  /** Rental bookings starting / ending today that still need a hand-over / return. */
  rentalHandoversToday?: number;
  rentalReturnsToday?: number;
}

export interface DashboardAggregatesResponse {
  success: boolean;
  data: DashboardAggregates;
}
