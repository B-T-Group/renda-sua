/**
 * Business "orders of the day" and "sales by item" (GET /orders/sales and
 * GET /delegate/orders/sales). Amounts are the business's own item prices and
 * item tax only; nothing here reads client fees, commission or buyer totals.
 */

export const SALES_PERIODS = ['today', 'yesterday', '7d', '30d'] as const;
export type SalesPeriod = (typeof SALES_PERIODS)[number];
/** Period selector value on the Orders view; `all` is the existing order list. */
export type OrdersPeriodChoice = SalesPeriod | 'all';
export type SalesView = 'orders' | 'items';
export const SALES_STATUSES = ['all', 'active', 'completed'] as const;
export type SalesStatus = (typeof SALES_STATUSES)[number];

export interface SalesOrderItem {
  id: string | null;
  itemId: string | null;
  itemVariantId: string | null;
  itemName: string | null;
  variantName: string | null;
  quantity: number;
  thumbnailUrl: string | null;
}

export interface SalesOrder {
  id: string;
  orderNumber: string | null;
  createdAt: string;
  currentStatus: string | null;
  currency: string | null;
  businessLocationId: string | null;
  businessLocationName: string | null;
  clientName: string | null;
  fulfillmentMethod: string | null;
  eatIn: boolean | null;
  tableLabel: string | null;
  isCookedFoodPickup: boolean | null;
  merchantAmount: number;
  itemTaxAmount: number;
  itemCount: number;
  items: SalesOrderItem[];
}

export interface SalesItemRow {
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

export interface BusinessOrderSalesResponse {
  success: true;
  period: SalesPeriod;
  status: SalesStatus;
  timezone: string;
  windowStart: string;
  windowEnd: string;
  locationId: string | null;
  currency: string | null;
  summary: {
    orderCount: number;
    totalItemsSold: number;
    merchantRevenue: number;
    itemTaxTotal: number;
  };
  orders: SalesOrder[];
  items: SalesItemRow[];
}

export interface BusinessSalesSelection {
  view: SalesView;
  period: OrdersPeriodChoice;
  status: SalesStatus;
  /** True when a bounded period is active (data comes from GET /orders/sales). */
  bounded: boolean;
}

function isSalesPeriod(value: string | null): value is SalesPeriod {
  return !!value && (SALES_PERIODS as readonly string[]).includes(value);
}

/**
 * Reads `?period=` and `?view=`. Defaults: Orders view, All periods.
 * The By item view always has a bounded period (All falls back to Today).
 */
export function readBusinessSalesSelection(
  params: URLSearchParams
): BusinessSalesSelection {
  const view: SalesView = params.get('view') === 'items' ? 'items' : 'orders';
  const rawPeriod = params.get('period');
  let period: OrdersPeriodChoice = isSalesPeriod(rawPeriod)
    ? rawPeriod
    : rawPeriod === 'all'
      ? 'all'
      : view === 'items'
        ? 'today'
        : 'all';
  if (view === 'items' && period === 'all') period = 'today';
  const rawStatus = params.get('status');
  const status: SalesStatus =
    rawStatus && (SALES_STATUSES as readonly string[]).includes(rawStatus)
      ? (rawStatus as SalesStatus)
      : 'all';
  return { view, period, status, bounded: period !== 'all' };
}

/** Writes the selection into the URL, keeping other params (location, queue…). */
export function writeBusinessSalesSelection(
  params: URLSearchParams,
  next: { view: SalesView; period: OrdersPeriodChoice; status?: SalesStatus }
): URLSearchParams {
  const out = new URLSearchParams(params);
  const period =
    next.view === 'items' && next.period === 'all' ? 'today' : next.period;
  if (next.view === 'orders' && period === 'all') out.delete('view');
  else out.set('view', next.view);
  if (next.view === 'orders' && period === 'all') out.delete('period');
  else out.set('period', period);
  const status = next.status ?? 'all';
  if (status === 'all' || period === 'all') out.delete('status');
  else out.set('status', status);
  return out;
}

/** Periods offered by the selector for each view. */
export function periodsForView(
  view: SalesView,
  current: OrdersPeriodChoice
): OrdersPeriodChoice[] {
  if (view === 'items') return ['today', 'yesterday', '7d', '30d'];
  // 30 days is only offered on By item, but keep it visible if a link opened it.
  return current === '30d'
    ? ['today', 'yesterday', '7d', '30d', 'all']
    : ['today', 'yesterday', '7d', 'all'];
}

export function salesCacheKey(input: {
  delegate: boolean;
  period: SalesPeriod;
  status: SalesStatus;
  locationId: string | null;
}): string {
  return [
    input.delegate ? 'delegate' : 'owner',
    input.period,
    input.status,
    input.delegate ? '' : input.locationId ?? '',
  ].join('|');
}
