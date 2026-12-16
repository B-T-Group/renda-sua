/** Seller/admin view of an export order: what the person running it does next. */
export type ExportOrderManageStep =
  | 'review'
  | 'price'
  | 'reprice'
  | 'waitChanges'
  | 'waitDeposit'
  | 'waitStart'
  | 'ready'
  | 'waitBalance'
  | 'ship'
  | 'waitDelivery'
  | 'done'
  | 'stopped';

const STEP_BY_STATUS: Record<string, ExportOrderManageStep> = {
  SUBMITTED: 'review',
  IN_REVIEW: 'review',
  CHANGES_REQUESTED: 'waitChanges',
  MFR_QUOTE: 'price',
  PROFORMA_ISSUED: 'reprice',
  INVOICED: 'waitDeposit',
  DEPOSIT_REQUIRED: 'waitDeposit',
  DEPOSIT_RECEIVED: 'waitStart',
  IN_PRODUCTION: 'ready',
  READY: 'waitBalance',
  BALANCE_REQUIRED: 'waitBalance',
  PAID_IN_FULL: 'ship',
  FINANCED_30: 'ship',
  FINANCED_60: 'ship',
  SHIPPED: 'waitDelivery',
  DELIVERED: 'done',
  CLOSED: 'done',
  REVIEWED: 'done',
  REJECTED: 'stopped',
  CANCELLED: 'stopped',
};

const ACTIONABLE = new Set<ExportOrderManageStep>([
  'review',
  'price',
  'ready',
  'ship',
]);

export function exportOrderManageStep(status: string): ExportOrderManageStep {
  return STEP_BY_STATUS[status] ?? 'waitStart';
}

/** True when the seller/admin has something to do right now. */
export function exportOrderManagerMustAct(status: string): boolean {
  return ACTIONABLE.has(exportOrderManageStep(status));
}

/** Maps an API error to the copy key the manage panel shows. */
export function exportOrderManageErrorKey(
  message?: string | null
): 'balanceNotPaid' | 'actionError' {
  return /balance must be paid|balance must be recorded/i.test(message ?? '')
    ? 'balanceNotPaid'
    : 'actionError';
}

const SELLER_LABELS: Record<string, string> = {
  MFR_QUOTE: 'Price needed',
  PROFORMA_ISSUED: 'Proforma sent',
  DEPOSIT_REQUIRED: 'Awaiting deposit',
  BALANCE_REQUIRED: 'Awaiting balance',
  CHANGES_REQUESTED: 'Awaiting buyer',
};

type Translate = (key: string, defaultValue: string) => string;

/**
 * Status chip text/colour for the seller: the buyer-voiced labels ("Preparing
 * your quote", "Deposit due") are reworded, and only steps the seller must act
 * on are highlighted.
 */
export function exportOrderSellerStatus(
  t: Translate,
  status: string,
  buyerLabel: string,
  buyerColor: 'default' | 'info' | 'warning' | 'success' | 'error'
): {
  label: string;
  color: 'default' | 'info' | 'warning' | 'success' | 'error';
} {
  const label = SELLER_LABELS[status]
    ? t(`exportOrders.manage.status.${status}`, SELLER_LABELS[status])
    : buyerLabel;
  if (exportOrderManagerMustAct(status)) return { label, color: 'warning' };
  return { label, color: buyerColor === 'warning' ? 'info' : buyerColor };
}
