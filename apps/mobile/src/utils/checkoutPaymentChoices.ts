export type CheckoutTiming = 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';
export type MobileMoneyDeliveryTiming = 'pay_now' | 'pay_at_delivery';

type Translate = {
  translate(key: string, defaultValue: string): unknown;
}['translate'];

export interface MobileMoneyDeliveryChoice {
  payTiming: CheckoutTiming;
  /** Same conditions under which the former pay-now / pay-at-delivery toggle was shown. */
  canChooseTiming: boolean;
  payAfterConfirm: boolean;
  hasDeposit?: boolean;
}

export function resolveMobileMoneyDeliveryChoice(params: {
  checkoutMethod?: 'STRIPE' | 'MOBILE_MONEY';
  isDiaspora: boolean;
  payTiming: CheckoutTiming;
  payAtDeliveryAllowed: boolean;
  payNowEnabled: boolean;
  payAfterConfirm: boolean;
  hasDeposit?: boolean;
}): MobileMoneyDeliveryChoice | undefined {
  if (params.checkoutMethod !== 'MOBILE_MONEY' || params.isDiaspora)
    return undefined;
  // Pay on delivery is a single separate card rendered from server eligibility.
  // This online card only represents paying now or after confirmation.
  const onlineTiming =
    !params.payAfterConfirm && !params.payNowEnabled ? 'pay_at_delivery' : 'pay_now';
  return {
    payTiming: onlineTiming,
    canChooseTiming: false,
    payAfterConfirm: params.payAfterConfirm,
    hasDeposit: false,
  };
}

export function visibleMobileMoneyDeliveryTimings(
  choice: MobileMoneyDeliveryChoice
): MobileMoneyDeliveryTiming[] {
  if (choice.canChooseTiming) return ['pay_now', 'pay_at_delivery'];
  // Fixed timing: show only the option the order will actually use.
  if (!choice.payAfterConfirm && choice.payTiming === 'pay_at_delivery') return [];
  return ['pay_now'];
}

function tr(t: Translate, key: string, fallback: string): string {
  const value = t(key, fallback);
  return typeof value === 'string' ? value : fallback;
}

export function checkoutSubmitLabel(params: {
  t: Translate;
  isStripeRail: boolean;
  isCash: boolean;
  payTiming: CheckoutTiming;
  payAfterConfirm: boolean;
  depositLabel?: string | null;
}): string {
  const { t } = params;
  const placeOrder = tr(t, 'client.placeOrder.submit', 'Place order');
  if (params.isCash) return placeOrder;
  if (params.isStripeRail) return tr(t, 'checkout.payNow', 'Pay now');
  if (params.depositLabel) return params.depositLabel;
  if (params.payAfterConfirm || params.payTiming !== 'pay_now')
    return placeOrder;
  return tr(t, 'checkout.payWithMoMo', 'Pay with MoMo');
}
