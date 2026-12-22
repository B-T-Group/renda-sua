/** GET /orders/sales and GET /delegate/orders/sales (backend #1352). Business-side amounts only. */

export type SalesPeriod = 'today' | 'yesterday' | '7d' | '30d';
export type SalesStatusFilter = 'all' | 'active' | 'completed';
/** Period chips on the Orders screen; 'all' is the existing paginated GET /orders list. */
export type OrdersPeriodChoice = SalesPeriod | 'all';
export type OrdersSalesView = 'orders' | 'items';

export interface BusinessSalesOrderLine {
  id: string | null;
  itemId: string | null;
  itemVariantId: string | null;
  itemName: string | null;
  variantName: string | null;
  quantity: number;
  thumbnailUrl: string | null;
}

export interface BusinessSalesOrder {
  id: string;
  orderNumber: string | null;
  createdAt: string;
  currentStatus: string | null;
  currency: string | null;
  businessLocationId: string | null;
  businessLocationName: string | null;
  clientName: string | null;
  fulfillmentMethod: string | null;
  fulfillmentTiming: string | null;
  paymentTiming: string | null;
  paymentStatus: string | null;
  paymentMethod: string | null;
  reconciliationStatus: string | null;
  eatIn: boolean | null;
  tableLabel: string | null;
  isCookedFoodPickup: boolean | null;
  pricingVersion: number | string | null;
  /** The business's own item price (never the service fee or commission). */
  merchantAmount: number;
  /** Item tax, separate from merchantAmount. */
  itemTaxAmount: number;
  itemCount: number;
  items: BusinessSalesOrderLine[];
}

export interface BusinessSalesItem {
  itemId: string | null;
  itemVariantId: string | null;
  itemName: string;
  variantName: string | null;
  thumbnailUrl: string | null;
  quantitySold: number;
  orderCount: number;
  merchantRevenue: number;
  currency: string | null;
}

export interface BusinessSalesSummary {
  orderCount: number;
  totalItemsSold: number;
  merchantRevenue: number;
  itemTaxTotal: number;
}

export interface BusinessSalesResponse {
  success: true;
  period: SalesPeriod;
  status: SalesStatusFilter;
  timezone: string;
  windowStart: string;
  windowEnd: string;
  locationId: string | null;
  currency: string | null;
  summary: BusinessSalesSummary;
  orders: BusinessSalesOrder[];
  items: BusinessSalesItem[];
}

export interface BusinessSalesQuery {
  period: SalesPeriod;
  status?: SalesStatusFilter;
  /** Owner only; the delegate endpoint is always scoped to its location. */
  locationId?: string;
}
