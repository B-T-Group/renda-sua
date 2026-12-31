export function isPhoneRequiredError(err: unknown): boolean {
  const data = (
    err as { response?: { data?: { code?: string; error?: string } } } | null
  )?.response?.data;
  return data?.code === 'PHONE_NUMBER_REQUIRED' || data?.error === 'PHONE_NUMBER_REQUIRED';
}

export function localizedPurchasePhoneMessage(
  language: string | undefined,
  t: (key: string, defaultValue: string) => string
): string {
  return t(
    'checkoutInlinePhone.required',
    language?.toLowerCase().startsWith('fr')
      ? 'Ajoutez un numéro de téléphone pour passer votre commande.'
      : 'Add a phone number to place your order.'
  );
}
