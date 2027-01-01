export type OnlinePaymentMethod = 'STRIPE' | 'MOBILE_MONEY';

// Method syntax keeps this compatible with i18next's overloaded TFunction.
type Translate = {
  translate(key: string, defaultValue: string): unknown;
}['translate'];

function translate(t: Translate, key: string, defaultValue: string): string {
  const value = t(key, defaultValue);
  return typeof value === 'string' ? value : defaultValue;
}

/** Copy for the non-cash checkout option, based on the existing preflight checkout method. */
export function getOnlinePaymentCopy(
  method: OnlinePaymentMethod | null | undefined,
  t: Translate
): { label: string; description: string } | null {
  if (method === 'MOBILE_MONEY') {
    return {
      label: translate(t, 'cashAtPickup.checkout.mobileMoneyLabel', 'Mobile Money payment'),
      description: translate(t, 'cashAtPickup.checkout.mobileMoneyDesc', 'Pay in the app with Mobile Money'),
    };
  }
  if (method === 'STRIPE') {
    return {
      label: translate(t, 'cashAtPickup.checkout.cardLabel', 'Card payment'),
      description: translate(t, 'cashAtPickup.checkout.cardDesc', 'Pay in the app with a card'),
    };
  }
  return null;
}
