import type { BusinessOrder } from '../types/business/orders';
import type {
  BusinessSalesOrder,
  BusinessSalesQuery,
  OrdersPeriodChoice,
  OrdersSalesView,
  SalesPeriod,
} from '../types/business/orderSales';

export const ORDERS_VIEW_PERIODS: OrdersPeriodChoice[] = ['today', 'yesterday', '7d', 'all'];
export const ITEMS_VIEW_PERIODS: SalesPeriod[] = ['today', 'yesterday', '7d', '30d'];

export function isSalesPeriod(value: unknown): value is SalesPeriod {
  return value === 'today' || value === 'yesterday' || value === '7d' || value === '30d';
}

export function isOrdersPeriodChoice(value: unknown): value is OrdersPeriodChoice {
  return value === 'all' || isSalesPeriod(value);
}

/**
 * Owner: GET /orders/sales?period&status&location. Delegate: GET /delegate/orders/sales,
 * always limited to the delegation location, so no location is sent.
 */
export function businessSalesPath(mode: 'owner' | 'delegate', query: BusinessSalesQuery): string {
  const params = new URLSearchParams();
  params.set('period', query.period);
  if (query.status && query.status !== 'all') params.set('status', query.status);
  const location = query.locationId?.trim();
  if (mode === 'owner' && location) params.set('location', location);
  const base = mode === 'delegate' ? '/delegate/orders/sales' : '/orders/sales';
  return base + '?' + params.toString();
}

export function businessSalesCacheKey(mode: 'owner' | 'delegate', query: BusinessSalesQuery): string {
  const location = mode === 'owner' ? query.locationId?.trim() ?? '' : '';
  return [mode, query.period, query.status ?? 'all', location].join('|');
}

export type SalesScreenState = { period: OrdersPeriodChoice; view: OrdersSalesView };

/** Bounded period on either view, or By item (which is always bounded). */
export function salesNeeded(state: SalesScreenState): boolean {
  return state.view === 'items' || state.period !== 'all';
}

/** The existing paginated GET /orders list only shows on All + Orders. */
export function legacyListNeeded(state: SalesScreenState): boolean {
  return state.view === 'orders' && state.period === 'all';
}

export function selectPeriod(state: SalesScreenState, period: OrdersPeriodChoice): SalesScreenState {
  // By item has no "All": ignore it there.
  if (state.view === 'items' && period === 'all') return state;
  return { ...state, period };
}

export function selectView(state: SalesScreenState, view: OrdersSalesView): SalesScreenState {
  if (view === state.view) return state;
  // By item while on All starts on Today.
  if (view === 'items' && state.period === 'all') return { view, period: 'today' };
  return { ...state, view };
}

export type SalesNavParams = {
  initialPeriod?: string;
  initialView?: string;
  /** Changes on every Home tap so a repeated tap on an already mounted tab applies again. */
  salesNavAt?: number;
};

export function salesStateFromNavParams(params: SalesNavParams | undefined): SalesScreenState | null {
  if (!params) return null;
  const view: OrdersSalesView = params.initialView === 'items' ? 'items' : 'orders';
  const raw = params.initialPeriod;
  if (!isOrdersPeriodChoice(raw) && params.initialView == null) return null;
  let period: OrdersPeriodChoice = isOrdersPeriodChoice(raw) ? raw : 'today';
  if (view === 'items' && period === 'all') period = 'today';
  return { period, view };
}

/**
 * A sales order as the existing order row expects it. Amounts are the business's own
 * (merchantAmount as merchant_items_subtotal / subtotal); no service fee or buyer total.
 */
export function salesOrderToBusinessOrder(row: BusinessSalesOrder): BusinessOrder {
  return {
    id: row.id,
    order_number: row.orderNumber ?? '',
    created_at: row.createdAt,
    current_status: row.currentStatus ?? 'unknown',
    currency: row.currency ?? undefined,
    business_location_id: row.businessLocationId,
    business_location: row.businessLocationName
      ? { id: row.businessLocationId ?? '', name: row.businessLocationName }
      : undefined,
    fulfillment_method: row.fulfillmentMethod,
    fulfillment_timing: row.fulfillmentTiming,
    payment_timing: row.paymentTiming,
    payment_status: row.paymentStatus,
    payment_method: row.paymentMethod,
    reconciliation_status: row.reconciliationStatus ?? undefined,
    eat_in: row.eatIn === true,
    table_label: row.tableLabel,
    is_cooked_food_pickup: row.isCookedFoodPickup === true,
    pricing_version: row.pricingVersion ?? 1,
    merchant_items_subtotal: row.merchantAmount,
    subtotal: row.merchantAmount,
    item_tax_amount: row.itemTaxAmount,
    client: row.clientName ? { user: { first_name: row.clientName, last_name: '' } } : undefined,
    order_items: (row.items ?? []).map((line, index) => ({
      id: line.id ?? row.id + '-' + index,
      item_id: line.itemId,
      item_variant_id: line.itemVariantId,
      item_name: line.itemName ?? undefined,
      variant_name: line.variantName,
      quantity: line.quantity,
      variant_snapshot: line.thumbnailUrl ? { image_url: line.thumbnailUrl } : null,
    })),
  } as unknown as BusinessOrder;
}

export function salesItemKey(item: { itemId: string | null; itemVariantId: string | null; itemName: string; variantName: string | null }, index: number): string {
  return [item.itemId ?? 'name:' + item.itemName, item.itemVariantId ?? item.variantName ?? '', index].join('|');
}
