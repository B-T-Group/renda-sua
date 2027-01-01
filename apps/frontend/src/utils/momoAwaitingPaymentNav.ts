export type MobileMoneyAwaitingSource = 'checkout' | 'pickup' | 'retry' | 'claim';

export type MobileMoneyAwaitingPaymentState = {
  orderIds: string[];
  phoneE164: string;
  source: MobileMoneyAwaitingSource;
  orderNumbers?: string[];
  /** Optional confirmation payload to resume after paid (checkout). */
  confirmationState?: Record<string, unknown>;
  /** Local claim-hold payment id when source is claim. */
  claimTransactionId?: string;
  deferredPayment?: boolean;
  doorstepPayment?: boolean;
  doorstepCustomPhone?: boolean;
  phoneMasked?: string;
};

export function momoAwaitingStorageKey(orderIds: string[]): string {
  return `momoAwaiting:${orderIds.join(',')}`;
}

export function persistMomoAwaitingConfirmation(
  orderIds: string[],
  confirmationState?: Record<string, unknown>
): void {
  if (!confirmationState || !orderIds.length) return;
  try {
    sessionStorage.setItem(
      momoAwaitingStorageKey(orderIds),
      JSON.stringify(confirmationState)
    );
  } catch {
    // private mode / quota — poll still works from query params
  }
}

export function readMomoAwaitingConfirmation(
  orderIds: string[]
): Record<string, unknown> | undefined {
  if (!orderIds.length || typeof sessionStorage === 'undefined') return undefined;
  try {
    const raw = sessionStorage.getItem(momoAwaitingStorageKey(orderIds));
    if (!raw) return undefined;
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function splitCsv(value: string | null): string[] {
  return (value || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function parseSource(value: string | undefined | null): MobileMoneyAwaitingSource {
  if (value === 'pickup' || value === 'retry' || value === 'checkout' || value === 'claim') {
    return value;
  }
  return 'checkout';
}

/** Build a refresh-safe location (query params + optional sessionStorage). */
export function buildMomoAwaitingPaymentTo(
  state: MobileMoneyAwaitingPaymentState
): {
  pathname: string;
  search: string;
  state: MobileMoneyAwaitingPaymentState;
} {
  persistMomoAwaitingConfirmation(state.orderIds, state.confirmationState);
  const params = new URLSearchParams();
  params.set('orderIds', state.orderIds.join(','));
  if (state.phoneE164) params.set('phone', state.phoneE164);
  params.set('source', state.source);
  if (state.orderNumbers?.length) {
    params.set('orderNumbers', state.orderNumbers.join(','));
  }
  if (state.claimTransactionId) {
    params.set('claimTransactionId', state.claimTransactionId);
  }
  if (state.deferredPayment) params.set('deferred', '1');
  if (state.doorstepPayment) params.set('doorstep', '1');
  if (state.doorstepPayment && state.doorstepCustomPhone)
    params.set('doorstepCustomPhone', '1');
  if (state.phoneMasked) params.set('phoneMasked', state.phoneMasked);
  return {
    pathname: '/orders/awaiting-payment',
    search: `?${params.toString()}`,
    state,
  };
}

/** Prefer URL query (survives refresh); fall back to location.state / sessionStorage. */
export function parseMomoAwaitingPaymentParams(
  search: string,
  locationState?: Partial<MobileMoneyAwaitingPaymentState> | null
): MobileMoneyAwaitingPaymentState {
  const query = new URLSearchParams(search);
  const fromQuery = splitCsv(query.get('orderIds'));
  const orderIds = fromQuery.length ? fromQuery : locationState?.orderIds ?? [];
  const phoneE164 = query.get('phone')?.trim() || locationState?.phoneE164 || '';
  const source = parseSource(query.get('source') || locationState?.source);
  const numbersQuery = splitCsv(query.get('orderNumbers'));
  const orderNumbers = numbersQuery.length
    ? numbersQuery
    : locationState?.orderNumbers;
  const confirmationState =
    locationState?.confirmationState || readMomoAwaitingConfirmation(orderIds);
  const deferredPayment =
    query.get('deferred') === '1' || locationState?.deferredPayment === true;
  const claimTransactionId =
    query.get('claimTransactionId')?.trim() ||
    locationState?.claimTransactionId;
  return {
    orderIds,
    phoneE164,
    source,
    orderNumbers,
    confirmationState,
    claimTransactionId,
    ...(deferredPayment ? { deferredPayment: true } : {}),
    ...(query.get('doorstep') === '1' || locationState?.doorstepPayment
      ? { doorstepPayment: true }
      : {}),
    ...(query.get('doorstepCustomPhone') === '1' ||
    locationState?.doorstepCustomPhone === true
      ? { doorstepCustomPhone: true }
      : {}),
    ...(query.get('phoneMasked') || locationState?.phoneMasked
      ? { phoneMasked: query.get('phoneMasked') || locationState?.phoneMasked }
      : {}),
  };
}

export function buildClaimAwaitingPaymentTo(input: {
  orderId: string;
  orderNumber?: string;
  phoneE164: string;
  claimTransactionId?: string;
}) {
  return buildMomoAwaitingPaymentTo({
    orderIds: [input.orderId],
    phoneE164: input.phoneE164,
    source: 'claim',
    orderNumbers: input.orderNumber ? [input.orderNumber] : undefined,
    claimTransactionId: input.claimTransactionId,
  });
}

/** Local claim-hold id required before the awaiting screen can poll. */
export function claimHoldTransactionId(
  body:
    | {
        success?: boolean;
        message?: string;
        paymentTransaction?: { id?: string | null } | null;
      }
    | null
    | undefined,
  fallbackMessage = 'Failed to claim order with topup'
): string {
  const nextId = body?.paymentTransaction?.id?.trim();
  if (!body?.success || !nextId) {
    throw new Error(body?.message || fallbackMessage);
  }
  return nextId;
}
